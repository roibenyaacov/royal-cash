'use client'

import Link from 'next/link'
import { useLocale } from '@/lib/i18n/locale-context'
import { fill } from '@/lib/i18n/fill'
import { useTournament } from '@/hooks/use-tournament'
import { clockFace, positionAt } from '@/lib/tournament/clock'
import type { TournamentState } from '@/lib/tournament/types'
import { blindsOf, cash, ltr } from '@/components/tournament/bits'
import { Chevron, GOLD, TrophyIcon } from './home-bits'

/** A tournament running in this group: level, blinds and the live countdown. */
export function TournamentHero({
  initial,
  compact = false,
}: {
  initial: TournamentState
  compact?: boolean
}) {
  const { t } = useLocale()
  const { state: live, gone, clock } = useTournament(initial.game_id, initial)
  const state = live ?? initial
  const position = positionAt(state.levels, clock.elapsedMs)
  if (gone || !position) return null

  const paused = state.state === 'paused'
  const level = position.isBreak
    ? t.tour.breakTitle
    : position.isLast
      ? t.tour.lastLevel
      : fill(t.tour.levelN, { n: ltr(position.number) })
  const shown = position.isBreak ? position.nextLevel : position.level
  const face = clockFace(position)
  const left = `${ltr(`${state.players_left}/${state.players.length}`)} ${t.home.players}`

  const label = (
    <span className="flex items-center gap-1.5 text-sm text-text-secondary">
      <TrophyIcon className="w-4 h-4 text-accent" />
      {t.home.tournament}
    </span>
  )
  const pill = paused ? (
    <span className="text-sm font-semibold text-warning bg-warning/10 px-2.5 py-1 rounded-full">{t.tour.paused}</span>
  ) : (
    <span className="flex items-center gap-1.5 text-sm font-semibold text-positive bg-positive/10 px-2.5 py-1 rounded-full">
      <span className="home-ping w-[7px] h-[7px] rounded-full bg-positive" />
      {t.home.live}
    </span>
  )
  const href = `/groups/${state.group_id}/games/${state.game_id}`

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
            {pill}
          </div>
          <p className="text-sm text-text-secondary mt-1.5 tabular-nums">
            {level}
            {shown && ` · ${blindsOf(shown)}`}
          </p>
        </div>
        <span dir="ltr" className={`text-2xl font-bold tabular-nums ${paused ? 'clock-blink' : ''}`}>
          {face}
        </span>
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
        {pill}
      </div>
      <p className="text-center text-base font-semibold text-text-secondary mt-3 tabular-nums">
        {level}
        {shown && <span className="text-accent"> · {blindsOf(shown)}</span>}
      </p>
      <p
        dir="ltr"
        className={`text-center text-[64px] leading-[68px] font-bold tracking-[-0.02em] tabular-nums ${paused ? 'clock-blink' : ''}`}
      >
        {face}
      </p>
      <div className="h-1.5 rounded-full bg-border mt-2 overflow-hidden">
        <div className="h-full rounded-full bg-accent" style={{ width: `${position.fraction * 100}%` }} />
      </div>
      <p className="text-center text-[15px] text-text-secondary mt-3 tabular-nums">
        {left} · {t.home.pot} <b className="font-semibold text-text-primary">{cash(state.pot, t, state.currency)}</b>
      </p>
      <span
        className="mt-4 h-[50px] rounded-xl flex items-center justify-center gap-2 text-[15px] font-bold text-black"
        style={{ background: GOLD }}
      >
        {t.home.backToTournament}
        <svg viewBox="0 0 24 24" className="w-4 h-4 rtl:rotate-0 ltr:rotate-180" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M19 12H5M11 6l-6 6 6 6" />
        </svg>
      </span>
    </Link>
  )
}
