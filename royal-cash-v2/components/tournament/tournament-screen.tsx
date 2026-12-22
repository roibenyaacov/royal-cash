'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale } from '@/lib/i18n/locale-context'
import { fill } from '@/lib/i18n/fill'
import { createClient } from '@/lib/supabase/client'
import { deleteGameAction } from '@/app/actions/games'
import { useTournament, type SyncStatus } from '@/hooks/use-tournament'
import { useTournamentSound } from '@/hooks/use-tournament-sound'
import { useWakeLock } from '@/hooks/use-wake-lock'
import { getTournamentEvents } from '@/lib/db/tournaments'
import { hourAt, positionAt } from '@/lib/tournament/clock'
import { startMs } from '@/lib/tournament/structure'
import type { TournamentEvent, TournamentLevel, TournamentState } from '@/lib/tournament/types'
import { PageHeader } from '@/components/layout/page-header'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Button } from '@/components/ui/button'
import { ConfirmSheet } from '@/components/ui/confirm-sheet'
import { HeaderIconButton } from '@/components/ui/header-icon-button'
import { blindsOf, cardClass, cash, errorText, Icon, StepperRow, type IconName } from './bits'
import { BigClock, useWindowSize } from './big-clock'
import { LevelsSheet } from './levels-sheet'
import { LiveView, type LiveTab } from './live-view'
import { LobbyActions, LobbyView } from './lobby-view'
import { TvSheet } from './tv-sheet'
import type { TourPlayer } from './tour-player'

const NOTICE_MS = 4_000
/** A phone lying on its side; a tablet or a computer keeps the full screen. */
const SIDEWAYS_MAX_HEIGHT = 500

const SYNC = {
  synced: { dot: 'bg-positive', text: 'text-positive' },
  connecting: { dot: 'bg-warning animate-pulse', text: 'text-warning' },
  offline: { dot: 'bg-negative', text: 'text-negative' },
} satisfies Record<SyncStatus, { dot: string; text: string }>

/** One tournament from waiting to finished: the same page changes with it. */
export function TournamentScreen({
  groupId,
  initial,
  players,
  roster,
}: {
  groupId: string
  initial: TournamentState
  /** Everyone who may appear by name: the roster and who is seated. */
  players: TourPlayer[]
  /** The group's players, to add from. */
  roster: TourPlayer[]
}) {
  const { t } = useLocale()
  const router = useRouter()
  const { state: live, status, gone, busy, clock, refresh, clockAction, update } = useTournament(
    initial.game_id,
    initial,
  )
  const state = live ?? initial
  const { now, elapsedMs } = clock
  const position = positionAt(state.levels, elapsedMs)
  const started = state.state === 'running' || state.state === 'paused'

  const [people, setPeople] = useState(() => new Map(players.map((p) => [p.id, p])))
  const addPerson = useCallback(
    (p: TourPlayer) => setPeople((prev) => new Map(prev).set(p.id, p)),
    [],
  )
  const [tab, setTab] = useState<LiveTab>('structure')
  const [full, setFull] = useState(false)
  const [sheet, setSheet] = useState<'menu' | 'tv' | 'levels' | 'next' | 'cancel' | null>(null)
  const [draft, setDraft] = useState<TournamentLevel[]>([])
  const [levelsError, setLevelsError] = useState('')
  const [notice, setNotice] = useState('')

  useWakeLock(started)
  const sound = useTournamentSound(started ? state : null, elapsedMs, now != null)

  // Somebody else added a player this page has never heard of.
  const unknown = state.players.some((p) => !people.has(p.player_id))
  useEffect(() => {
    if (unknown) router.refresh()
  }, [unknown, router])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPeople((prev) => new Map([...prev, ...players.map((p) => [p.id, p] as const)]))
  }, [players])

  // The log says when each level really began, so it is read whenever anything
  // happens, not only when its tab is open.
  const [events, setEvents] = useState<TournamentEvent[]>([])
  useEffect(() => {
    let stale = false
    getTournamentEvents(createClient(), state.game_id)
      .then((e) => !stale && setEvents(e))
      .catch(() => {})
    return () => {
      stale = true
    }
  }, [state.game_id, state.version])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice])

  // ----- the phone on its side -----
  const size = useWindowSize()
  const sideways = !!size && size.width > size.height && size.height <= SIDEWAYS_MAX_HEIGHT
  const big = (full || sideways) && state.state !== 'finished' && !gone
  const scroll = useRef(0)
  useEffect(() => {
    if (big) return
    const remember = () => {
      scroll.current = window.scrollY
    }
    window.addEventListener('scroll', remember, { passive: true })
    return () => window.removeEventListener('scroll', remember)
  }, [big])
  useEffect(() => {
    if (!big) return
    const y = scroll.current
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
      // Upright again: the page has its old width back only after layout.
      requestAnimationFrame(() => window.scrollTo(0, y))
    }
  }, [big])

  const act = async (...args: Parameters<typeof clockAction>) => {
    const code = await clockAction(...args)
    if (code) setNotice(errorText(t, code))
    return !code
  }

  // ----- levels -----
  function openLevels(levels = state.levels) {
    setDraft(levels)
    setLevelsError('')
    setSheet('levels')
  }
  async function saveLevels() {
    if (JSON.stringify(draft) === JSON.stringify(state.levels)) return setSheet(null)
    // Past the end of the last level the clock went on alone. The first level
    // added takes that time in, so it opens now, at its full length.
    const over = position?.overtimeMs ?? 0
    const first = state.levels.length
    const levels =
      over > 0 && draft.length > first
        ? draft.map((l, i) =>
            i === first ? { ...l, duration_sec: l.duration_sec + Math.ceil(over / 1000) } : l,
          )
        : draft
    const code = await update({ levels })
    if (code) setLevelsError(errorText(t, code))
    else setSheet(null)
  }

  const names = useMemo(
    () => new Map([...people.values()].filter((p) => p.userId).map((p) => [p.userId!, p.name])),
    [people],
  )

  if (gone || state.state === 'finished') {
    return (
      <>
        <PageHeader title={state.name} showBack />
        <main className="flex-1 flex flex-col items-center justify-center gap-5 px-6">
          <p className="text-xl font-bold">{gone ? t.tour.gone : t.tour.ended}</p>
          <Button className="min-w-40" onClick={() => router.replace(`/groups/${groupId}`)}>
            {t.tour.toGroup}
          </Button>
        </main>
      </>
    )
  }

  const upcoming = position && state.levels[position.index + 1]
  const waitingFor =
    state.state === 'lobby' && state.scheduled_at && (now ?? state.server_now_ms) < Date.parse(state.scheduled_at)
  const square =
    'w-11 h-11 rounded-[10px] border border-border bg-surface-elevated flex items-center justify-center active:brightness-90'
  const menuRow =
    'w-full min-h-14 px-4 flex items-center gap-3.5 text-base text-start active:bg-surface-elevated/60 disabled:opacity-40'
  const menu: { icon: IconName; label: string; go: () => void; show: boolean; danger?: boolean }[] = [
    {
      icon: 'play',
      label: upcoming?.kind === 'break' ? t.tour.toBreak : t.tour.toNext,
      go: () => setSheet('next'),
      show: started && !!upcoming,
    },
    { icon: 'pencil', label: t.tour.editLevels, go: () => openLevels(), show: state.can_edit },
    { icon: 'tv', label: t.tour.tv.show, go: () => setSheet('tv'), show: true },
    { icon: 'x', label: t.tour.cancelTitle, go: () => setSheet('cancel'), show: true, danger: true },
  ]
  // Moving on from the last level re-entry is open in closes it.
  const closesRebuy =
    !!position &&
    state.rebuy_close_ms != null &&
    elapsedMs < state.rebuy_close_ms &&
    startMs(state.levels, position.index + 1) >= state.rebuy_close_ms

  return (
    <>
      <PageHeader
        title={state.name}
        showBack
        action={
          <HeaderIconButton label={t.tour.menu} onClick={() => setSheet('menu')}>
            <Icon name="dots" />
          </HeaderIconButton>
        }
      />

      <main className="flex-1 px-4 pt-1.5 pb-6 flex flex-col gap-3">
        {!waitingFor && (
          <div className="flex items-center justify-between h-11">
            <span role="status" className={`flex items-center gap-1.5 text-sm font-semibold ${SYNC[status].text}`}>
              <span className={`w-2 h-2 rounded-full ${SYNC[status].dot}`} />
              {t.tour[status]}
            </span>
            <span className="flex gap-2">
              <button
                type="button"
                aria-label={sound.muted ? t.tour.soundOff : t.tour.soundOn}
                aria-pressed={!sound.muted}
                onClick={sound.toggle}
                className={`${square} ${sound.muted ? 'text-text-secondary' : ''}`}
              >
                <Icon name={sound.muted ? 'muted' : 'sound'} />
              </button>
              <button type="button" aria-label={t.tour.tv.show} onClick={() => setSheet('tv')} className={square}>
                <Icon name="tv" />
              </button>
              <button type="button" aria-label={t.tour.fullscreen} onClick={() => setFull(true)} className={square}>
                <Icon name="expand" />
              </button>
            </span>
          </div>
        )}

        {started && position ? (
          <LiveView
            state={state}
            position={position}
            elapsedMs={elapsedMs}
            now={now}
            events={events}
            people={people}
            names={names}
            tab={tab}
            onTab={setTab}
            busy={busy}
            onToggle={() => act(state.state === 'running' ? 'pause' : 'resume')}
            onAddLevels={state.can_edit ? () => openLevels() : undefined}
          />
        ) : (
          <LobbyView
            state={state}
            now={now}
            scheduled={!!waitingFor}
            people={people}
            roster={roster}
            groupId={groupId}
            onPerson={addPerson}
            onChanged={refresh}
            onNotice={setNotice}
            onTv={() => setSheet('tv')}
          />
        )}
      </main>

      {state.state === 'lobby' && (
        <LobbyActions
          state={state}
          scheduled={!!waitingFor}
          groupId={groupId}
          busy={busy}
          onStart={() => act('start')}
          onNotice={setNotice}
        />
      )}

      {notice && (
        <div
          role="alert"
          className="fixed inset-x-4 top-[calc(100px+var(--safe-top))] z-[65] rounded-xl border border-negative/40 bg-[#2a1717] px-4 py-3 text-[15px] font-semibold text-negative text-center shadow-lg"
        >
          {notice}
        </div>
      )}

      {big && (
        <BigClock
          face={{
            ...state,
            players: state.players.length,
            pot: state.show_pot_on_display ? cash(state.pot, t, state.currency) : null,
          }}
          elapsedMs={elapsedMs}
          now={now}
          turned={full && !!size && size.height > size.width}
          onTap={full ? () => setFull(false) : undefined}
          tapLabel={t.tour.exitFullscreen}
        />
      )}

      <BottomSheet open={sheet === 'menu'} onClose={() => setSheet(null)} title={state.name}>
        <div className={cardClass}>
          {started && (
            <StepperRow
              label={t.tour.levelTime}
              value={fill(t.tour.minutes, { n: '±1' })}
              less={t.tour.minuteLess}
              more={t.tour.minuteMore}
              canLess={!busy}
              canMore={!busy}
              onStep={(d) => void act('adjust', d * 60)}
            />
          )}
          {menu
            .filter((m) => m.show)
            .map((m) => (
              <button key={m.label} type="button" onClick={m.go} className={`${menuRow} ${m.danger ? 'text-negative' : ''}`}>
                <Icon name={m.icon} className={`w-5 h-5 ${m.danger ? '' : 'text-accent'}`} />
                {m.label}
              </button>
            ))}
        </div>
      </BottomSheet>

      <BottomSheet
        open={sheet === 'next'}
        onClose={() => setSheet(null)}
        title={upcoming?.kind === 'break' ? t.tour.toBreak : t.tour.toNext}
      >
        <div className="flex flex-col gap-4">
          <p className="text-base text-text-secondary">
            {upcoming &&
              (upcoming.kind === 'break'
                ? t.tour.nextConfirmBreak
                : fill(t.tour.nextConfirm, { to: blindsOf(upcoming) }))}
            {(closesRebuy || position?.isBreak) && (
              <b className="block mt-1 font-semibold text-warning">
                {closesRebuy ? t.tour.nextClosesRebuy : t.tour.skipsBreak}
              </b>
            )}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setSheet(null)}>
              {t.tour.back}
            </Button>
            <Button
              className="flex-1"
              disabled={busy}
              onClick={() => {
                setSheet(null)
                void act('next')
              }}
            >
              {t.tour.move}
            </Button>
          </div>
        </div>
      </BottomSheet>

      <LevelsSheet
        open={sheet === 'levels'}
        onClose={() => setSheet(null)}
        levels={draft}
        onChange={setDraft}
        lockedThrough={started && position ? position.index : -1}
        startsAt={(ls, i) => {
          if (now == null) return null
          if (!started) return (waitingFor ? Date.parse(state.scheduled_at!) : now) + startMs(ls, i)
          return position && i <= position.index ? null : hourAt(startMs(ls, i), elapsedMs, now)
        }}
        doneLabel={t.tour.save}
        onDone={saveLevels}
        busy={busy}
        error={levelsError}
      />

      {sheet === 'tv' && (
        <TvSheet
          onClose={() => setSheet(null)}
          groupId={groupId}
          gameId={state.game_id}
          onFullscreen={() => {
            setSheet(null)
            setFull(true)
          }}
          pot={
            state.can_edit
              ? {
                  shown: state.show_pot_on_display,
                  disabled: busy,
                  onChange: (shown) =>
                    void update({ show_pot_on_display: shown }).then(
                      (code) => code && setNotice(errorText(t, code)),
                    ),
                }
              : undefined
          }
        />
      )}

      <ConfirmSheet
        open={sheet === 'cancel'}
        onClose={() => setSheet(null)}
        title={t.tour.cancelTitle}
        message={state.state === 'lobby' ? t.tour.cancelLobby : t.tour.cancelRunning}
        cancelLabel={t.tour.back}
        confirmLabel={t.tour.cancelConfirm}
        onConfirm={async () => {
          try {
            await deleteGameAction(groupId, state.game_id)
          } catch (err) {
            setNotice(t.tour.errors.other)
            throw err
          }
          router.replace(`/groups/${groupId}`)
        }}
      />
    </>
  )
}
