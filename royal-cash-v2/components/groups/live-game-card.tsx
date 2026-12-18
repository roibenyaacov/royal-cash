'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useLocale } from '@/lib/i18n/locale-context'
import { createClient } from '@/lib/supabase/client'
import { useGameRealtime } from '@/hooks/use-game-realtime'
import { getLiveGameSnapshot, type LiveGameSnapshot } from '@/lib/db/home'
import { formatOpenedAt } from '@/lib/display/home'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { IosListGroup, IosListRow } from '@/components/ui/ios-list'
import type { Currency } from '@/lib/domain/types'

export type LiveGame = {
  id: string
  groupId: string
  groupName: string
  name: string
  currency: Currency
  createdAt: string
}

const HIDDEN_KEY = 'rc_home_hidden_live_games'

function readHidden(): string[] {
  try {
    const raw = localStorage.getItem(HIDDEN_KEY)
    return raw ? (JSON.parse(raw) as string[]) : []
  } catch {
    return []
  }
}

// The home screen's "playing now" card. It follows the latest game the user
// can see; players and pot update live through the same realtime channel the
// table itself uses. The X hides the card on this device only, for that game:
// the table stays open, and a newer game brings the card back.
export function LiveGameCard({
  games,
  initialSnapshot,
}: {
  games: LiveGame[]
  initialSnapshot: LiveGameSnapshot | null
}) {
  const { t } = useLocale()
  const current = games[0]
  const [snapshot, setSnapshot] = useState(initialSnapshot)
  const [now, setNow] = useState<Date | null>(null)
  const [hidden, setHidden] = useState(false)
  const [showOthers, setShowOthers] = useState(false)

  const refresh = useCallback(() => {
    getLiveGameSnapshot(createClient(), current.id)
      .then(setSnapshot)
      .catch(() => {})
  }, [current.id])

  useGameRealtime(hidden ? null : current.id, refresh)

  // Dates and the hidden list are device-local, so they wait for mount to
  // keep server and client markup the same.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(new Date())
    setHidden(readHidden().includes(current.id))
  }, [current.id])

  const hide = () => {
    try {
      const next = [current.id, ...readHidden().filter((id) => id !== current.id)].slice(0, 20)
      localStorage.setItem(HIDDEN_KEY, JSON.stringify(next))
    } catch {
      // storage unavailable: hide for this visit only
    }
    setHidden(true)
  }

  if (hidden) return null

  const symbol = t.currency[current.currency] ?? '₪'
  const others = games.slice(1)

  return (
    <section className="flex flex-col gap-1.5">
      <Link
        href={`/groups/${current.groupId}/games/${current.id}`}
        className="block rounded-2xl border border-accent/70 bg-surface p-4 active:bg-surface-elevated transition-colors"
      >
        <div className="flex items-center justify-between gap-3">
          <p className="font-semibold text-text-primary truncate">
            <SpadeGlyph />
            <span className="ms-1.5">
              {t.groups.cashTable} · {current.groupName}
            </span>
          </p>
          <span className="flex items-center gap-1 shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-positive animate-pulse" />
            <span className="text-xs font-medium text-positive">{t.game.activeNow}</span>
            <button
              type="button"
              aria-label={t.groups.hideCard}
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                hide()
              }}
              className="-me-2 ms-1 w-8 h-8 flex items-center justify-center rounded-full text-text-muted active:bg-surface-elevated"
            >
              <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                <path d="M4 4l8 8M12 4l-8 8" />
              </svg>
            </button>
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 mt-3">
          <Stat label={t.groups.pot}>
            <span className="text-accent">
              {snapshot ? `${symbol}${snapshot.pot.toLocaleString('en-US')}` : '—'}
            </span>
          </Stat>
          <Stat label={t.game.playersCount}>
            {snapshot ? snapshot.playerCount : '—'}
          </Stat>
          <Stat label={t.groups.openedAt}>
            {now == null ? '—' : formatOpenedAt(current.createdAt, now, t.groups.today)}
          </Stat>
        </div>

        <p className="text-xs text-text-muted mt-3 text-end">{t.groups.backToGame} ›</p>
      </Link>

      {others.length > 0 && (
        <button
          type="button"
          onClick={() => setShowOthers(true)}
          className="text-xs text-text-secondary py-1.5 active:opacity-70"
        >
          {t.groups.moreLiveGames.replace('{count}', String(others.length))}
        </button>
      )}

      <BottomSheet
        open={showOthers}
        onClose={() => setShowOthers(false)}
        title={t.groups.liveGames}
      >
        <IosListGroup>
          {games.map((g) => (
            <IosListRow
              key={g.id}
              href={`/groups/${g.groupId}/games/${g.id}`}
              className="py-3.5 min-h-[56px]"
            >
              <p className="text-[16px] font-medium text-text-primary truncate">
                {g.groupName}
              </p>
              <p className="text-xs text-text-muted mt-0.5 truncate">{g.name}</p>
            </IosListRow>
          ))}
        </IosListGroup>
      </BottomSheet>
    </section>
  )
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-surface-elevated px-2 py-2 text-center min-w-0">
      <p className="text-[11px] text-text-muted truncate">{label}</p>
      <p
        dir="ltr"
        className="text-lg font-semibold text-text-primary tabular-nums leading-tight mt-0.5"
      >
        {children}
      </p>
    </div>
  )
}

function SpadeGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className="inline w-4 h-4 text-accent -mt-0.5"
      aria-hidden
    >
      <path d="M12 2C9 6 4 9 4 13.5C4 16 6 17.7 8.2 17.4C9.3 17.2 10.2 16.6 10.8 15.8C10.6 18 9.6 20 7.8 21H16.2C14.4 20 13.4 18 13.2 15.8C13.8 16.6 14.7 17.2 15.8 17.4C18 17.7 20 16 20 13.5C20 9 15 6 12 2Z" />
    </svg>
  )
}
