'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import {
  addEntry,
  bustPlayers,
  finishTournament,
  finishWithDeal,
  getTournamentEvents,
  getTournamentState,
  removeEntry,
  tournamentClock,
  TournamentError,
  undoEvent,
  updateTournament,
  type BustItem,
  type ClockAction,
  type TournamentSettings,
} from '@/lib/db/tournaments'
import { elapsedAt } from '@/lib/tournament/clock'
import type { TournamentDeal, TournamentEvent, TournamentState } from '@/lib/tournament/types'
import { useServerClock } from './use-server-clock'

const DEBOUNCE_MS = 100
const HEALTHY_POLL_MS = 15_000
const FALLBACK_POLL_MS = 4_000
/** With no answer for this long the screen says it is not in sync. */
const OFFLINE_AFTER_MS = 30_000

/** `code` is null when it worked. The command id finds the action in the log. */
export type Outcome = { code: string | null; commandId: string }

export type SyncStatus = 'synced' | 'connecting' | 'offline'

/**
 * One tournament, live: its state, the clock that follows the server, and the
 * actions on it. Realtime brings changes at once; polling covers for it.
 */
export function useTournament(gameId: string | null, initial: TournamentState | null) {
  const [state, setState] = useState(initial)
  const [status, setStatus] = useState<SyncStatus>('synced')
  const [gone, setGone] = useState(false)
  const [busy, setBusy] = useState(false)
  const acting = useRef(false)
  const lastAnswer = useRef(0)
  const clock = useServerClock(state)
  const { sync, serverNow } = clock

  // Answers can arrive out of order; an older one never replaces a newer.
  const accept = useCallback((next: TournamentState) => {
    setState((prev) => {
      if (!prev || prev.game_id !== next.game_id) return next
      if (next.version !== prev.version) return next.version > prev.version ? next : prev
      return next.server_now_ms >= prev.server_now_ms ? next : prev
    })
  }, [])

  const refresh = useCallback(async () => {
    if (!gameId) return
    const sentAt = Date.now()
    try {
      const next = await getTournamentState(createClient(), gameId)
      lastAnswer.current = Date.now()
      sync(sentAt, next.server_now_ms)
      setStatus('synced')
      // While an action is on its way its own answer decides.
      if (!acting.current) accept(next)
    } catch (err) {
      if (err instanceof TournamentError) {
        if (err.code === 'not_found' || err.code === 'not_group_member') setGone(true)
        return
      }
      setStatus(Date.now() - lastAnswer.current > OFFLINE_AFTER_MS ? 'offline' : 'connecting')
    }
  }, [gameId, sync, accept])

  useEffect(() => {
    if (!gameId) return
    const supabase = createClient()
    lastAnswer.current = Date.now()
    let cancelled = false
    let healthy = false
    let debounce: ReturnType<typeof setTimeout> | undefined
    let poll: ReturnType<typeof setInterval> | undefined
    let channel: ReturnType<typeof supabase.channel> | null = null

    const soon = () => {
      clearTimeout(debounce)
      debounce = setTimeout(() => void refresh(), DEBOUNCE_MS)
    }
    const every = (ms: number) => {
      clearInterval(poll)
      poll = setInterval(() => {
        if (document.visibilityState === 'visible') void refresh()
      }, ms)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    const onOffline = () => setStatus('connecting')

    async function subscribe() {
      const { data } = await supabase.auth.getSession()
      if (cancelled) return
      if (data.session?.access_token) await supabase.realtime.setAuth(data.session.access_token)
      if (cancelled) return
      const filter = `game_id=eq.${gameId}`
      // Every action raises the tournament's version. Only the lobby's list
      // of players changes without it.
      channel = supabase
        .channel(`tournament:${gameId}:${crypto.randomUUID()}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tournaments', filter }, soon)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'game_players', filter }, soon)
        .subscribe((s) => {
          if (cancelled) return
          const now = s === 'SUBSCRIBED'
          if (now) void refresh()
          if (now !== healthy) {
            healthy = now
            every(now ? HEALTHY_POLL_MS : FALLBACK_POLL_MS)
          }
        })
    }

    soon()
    every(FALLBACK_POLL_MS)
    void subscribe()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    window.addEventListener('offline', onOffline)
    const { data: auth } = supabase.auth.onAuthStateChange((_e, session) => {
      if (session?.access_token) void supabase.realtime.setAuth(session.access_token)
    })
    return () => {
      cancelled = true
      clearTimeout(debounce)
      clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
      window.removeEventListener('offline', onOffline)
      auth.subscription.unsubscribe()
      if (channel) void supabase.removeChannel(channel)
    }
  }, [gameId, refresh])

  /** Runs one action. Resolves to null when it worked, else to an error code. */
  const run = useCallback(
    async (
      optimistic: ((s: TournamentState) => TournamentState) | null,
      send: (s: TournamentState, commandId: string) => Promise<TournamentState>,
    ): Promise<string | null> => {
      if (!state || acting.current) return null
      acting.current = true
      setBusy(true)
      const before = state
      if (optimistic) setState(optimistic(before))
      const commandId = crypto.randomUUID()
      try {
        for (let attempt = 0; ; attempt++) {
          const sentAt = Date.now()
          try {
            const next = await send(before, commandId)
            lastAnswer.current = Date.now()
            sync(sentAt, next.server_now_ms)
            setStatus('synced')
            setState(next)
            return null
          } catch (err) {
            // Sending again is safe: the server applies a command id once.
            if (err instanceof TournamentError || attempt > 0) throw err
          }
        }
      } catch (err) {
        setState(before)
        if (!(err instanceof TournamentError)) setStatus('connecting')
        return err instanceof TournamentError ? err.code : 'network'
      } finally {
        acting.current = false
        setBusy(false)
        void refresh()
      }
    },
    [state, sync, refresh],
  )

  const clockAction = useCallback(
    (action: ClockAction, deltaSec = 0) =>
      run(
        action === 'pause' || action === 'resume'
          ? (s) => {
              const at = serverNow()
              return {
                ...s,
                state: action === 'pause' ? 'paused' : 'running',
                running: action === 'resume',
                elapsed_ms: elapsedAt(s, at),
                server_now_ms: at,
                paused_at: action === 'pause' ? new Date(at).toISOString() : null,
              }
            }
          : null,
        (s, id) => tournamentClock(createClient(), s.game_id, id, s.version, action, deltaSec),
      ),
    [run, serverNow],
  )

  const update = useCallback(
    (patch: Partial<TournamentSettings>) =>
      run(null, (s, id) => updateTournament(createClient(), s.game_id, id, s.version, patch)),
    [run],
  )

  /**
   * Entries, busts and undos. They wait in line rather than being dropped, so
   * a quick tap on one player and then another records both.
   */
  const line = useRef<Promise<unknown>>(Promise.resolve())
  const [waiting, setWaiting] = useState(0)
  const enqueue = useCallback(
    (send: (gameId: string, commandId: string) => Promise<TournamentState>): Promise<Outcome> => {
      const commandId = crypto.randomUUID()
      const job = line.current.then(async (): Promise<Outcome> => {
        if (!gameId) return { code: 'other', commandId }
        try {
          for (let attempt = 0; ; attempt++) {
            const sentAt = Date.now()
            try {
              const next = await send(gameId, commandId)
              lastAnswer.current = Date.now()
              sync(sentAt, next.server_now_ms)
              setStatus('synced')
              accept(next)
              return { code: null, commandId }
            } catch (err) {
              if (err instanceof TournamentError || attempt > 0) throw err
            }
          }
        } catch (err) {
          const known = err instanceof TournamentError
          if (!known) setStatus('connecting')
          void refresh()
          return { code: known ? err.code : 'network', commandId }
        } finally {
          setWaiting((n) => n - 1)
        }
      })
      setWaiting((n) => n + 1)
      line.current = job
      return job
    },
    [gameId, sync, accept, refresh],
  )
  const people = useMemo(
    () => ({
      bust: (items: BustItem[]) => enqueue((g, id) => bustPlayers(createClient(), g, id, items)),
      add: (playerId: string) => enqueue((g, id) => addEntry(createClient(), g, id, playerId)),
      remove: (playerId: string) => enqueue((g, id) => removeEntry(createClient(), g, id, playerId)),
      deal: (deal: TournamentDeal) => enqueue((g, id) => finishWithDeal(createClient(), g, id, deal)),
      finish: () => enqueue((g, id) => finishTournament(createClient(), g, id)),
      /** Takes back the newest action this fits, as the log has it right now. */
      undo: (which: (e: TournamentEvent) => boolean) => {
        // Found once: a second try must not move on to the action before it.
        let found: number | undefined
        return enqueue(async (g, id) => {
          if (found == null) {
            const events = await getTournamentEvents(createClient(), g)
            found = events.filter((e) => !e.undone_at && which(e)).at(-1)?.id
            if (found == null) throw new TournamentError('event_not_found')
          }
          return undoEvent(createClient(), g, id, found)
        })
      },
    }),
    [enqueue],
  )

  return { state, status, gone, busy, waiting: waiting > 0, clock, refresh, clockAction, update, people }
}
