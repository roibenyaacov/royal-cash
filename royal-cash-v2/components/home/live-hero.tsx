'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useLocale } from '@/lib/i18n/locale-context'
import { createClient } from '@/lib/supabase/client'
import { useGameRealtime } from '@/hooks/use-game-realtime'
import { getLiveGameSnapshot, type LiveGameSnapshot } from '@/lib/db/home'
import { runningTime } from '@/lib/display/home'
import { PlayerAvatar } from '@/components/games/player-avatar'
import type { Currency } from '@/lib/domain/types'
import { CardsIcon, Chevron, GOLD, TrophyIcon, money, useCountUp } from './home-bits'

export type HeroPlayer = { id: string; avatarSeed: string; imageUrl: string | null; name: string }

// A table is open in this group: it takes the top of the screen. The pot
// counts up on arrival and then follows every buy-in live, on the same
// realtime channel as the table itself. When a cash table and a tournament
// run side by side, each gets a compact card instead of one taking the top.
export function LiveHero({
  gameId,
  groupId,
  kind,
  currency,
  createdAt,
  initialSnapshot,
  seated,
  compact = false,
}: {
  gameId: string
  groupId: string
  kind: 'cash' | 'tournament'
  currency: Currency
  createdAt: string
  initialSnapshot: LiveGameSnapshot | null
  seated: HeroPlayer[]
  compact?: boolean
}) {
  const { t } = useLocale()
  const [snapshot, setSnapshot] = useState(initialSnapshot)
  // The running time is read off the viewer's own clock, so it waits for mount.
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(new Date())
    const timer = setInterval(() => setNow(new Date()), 15_000)
    return () => clearInterval(timer)
  }, [])
  const running = now && runningTime(createdAt, now)
  // A table left open for days says when it opened, not a three-digit clock.
  const age =
    running &&
    ('date' in running
      ? t.home.openedAt.replace('{time}', running.date)
      : t.home.runningFor.replace('{time}', running.clock))
  const refresh = useCallback(() => {
    getLiveGameSnapshot(createClient(), gameId).then(setSnapshot).catch(() => {})
  }, [gameId])
  useGameRealtime(gameId, refresh)

  const pot = useCountUp(snapshot?.pot ?? 0)
  const symbol = t.currency[currency] ?? '₪'
  const shown = seated.slice(0, 6)
  const extra = (snapshot?.playerCount ?? seated.length) - shown.length
  const count = snapshot?.playerCount ?? seated.length
  const href = `/groups/${groupId}/games/${gameId}`
  const label = (
    <span className="flex items-center gap-1.5 text-sm text-text-secondary">
      {kind === 'tournament' ? (
        <TrophyIcon className="w-4 h-4 text-accent" />
      ) : (
        <CardsIcon className="w-4 h-4 text-accent" />
      )}
      {kind === 'tournament' ? t.home.tournament : t.home.cashTable}
    </span>
  )
  const livePill = (
    <span className="flex items-center gap-1.5 text-sm font-semibold text-positive bg-positive/10 px-2.5 py-1 rounded-full">
      <span className="home-ping w-[7px] h-[7px] rounded-full bg-positive" />
      {t.home.live}
    </span>
  )

  if (compact) {
    return (
      <Link
        href={href}
        className="flex items-center gap-3 rounded-xl border border-accent/45 px-4 py-3.5 active:scale-[0.99] transition-transform"
        style={{ background: 'radial-gradient(120% 120% at 100% 0%, rgba(201,168,76,0.14) 0%, rgba(26,26,26,1) 60%)' }}
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            {label}
            {livePill}
          </div>
          <p className="text-sm text-text-muted mt-1.5">
            {count} {t.home.players}
            {age && ` · ${age}`}
          </p>
        </div>
        <div className="text-end shrink-0">
          <p
            dir="ltr"
            className="text-xl font-bold tabular-nums bg-clip-text text-transparent"
            style={{ backgroundImage: GOLD }}
          >
            {money(pot, symbol)}
          </p>
        </div>
        <Chevron className="text-accent shrink-0" />
      </Link>
    )
  }

  return (
    <Link
      href={href}
      className="block relative overflow-hidden rounded-[20px] border border-accent/55 p-[18px] active:scale-[0.99] transition-transform"
      style={{
        background:
          'radial-gradient(120% 90% at 100% 0%, rgba(201,168,76,0.18) 0%, rgba(26,26,26,1) 55%)',
      }}
    >
      <div className="flex items-center justify-between">
        {label}
        {livePill}
      </div>

      <p className="text-center text-sm text-text-secondary mt-3.5">
        {kind === 'tournament' ? t.home.pot : t.home.onTable}
      </p>
      <p
        dir="ltr"
        className="text-center text-4xl font-bold leading-tight tabular-nums bg-clip-text text-transparent"
        style={{ backgroundImage: GOLD }}
      >
        {money(pot, symbol)}
      </p>

      <p className="flex justify-center gap-2 text-sm text-text-secondary mt-1">
        <span>
          <b className="text-text-primary font-semibold tabular-nums">{count}</b>{' '}
          {t.home.players}
        </span>
        {age && (
          <>
            <span aria-hidden>·</span>
            <span className="tabular-nums">{age}</span>
          </>
        )}
      </p>

      {shown.length > 0 && (
        <div className="flex justify-center items-center mt-3.5" dir="ltr">
          {shown.map((p, i) => (
            <span key={p.id} className="rounded-full ring-2 ring-surface" style={{ marginLeft: i ? -8 : 0 }}>
              <PlayerAvatar playerId={p.avatarSeed} imageUrl={p.imageUrl} name={p.name} size={30} />
            </span>
          ))}
          {extra > 0 && <span className="ms-1.5 text-sm text-text-muted">+{extra}</span>}
        </div>
      )}

      <span
        className="mt-4 h-[50px] rounded-xl flex items-center justify-center gap-2 text-[15px] font-bold text-black"
        style={{ background: GOLD }}
      >
        {kind === 'tournament' ? t.home.backToTournament : t.home.backToTable}
        <svg viewBox="0 0 24 24" className="w-4 h-4 rtl:rotate-0 ltr:rotate-180" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M19 12H5M11 6l-6 6 6 6" />
        </svg>
      </span>
    </Link>
  )
}
