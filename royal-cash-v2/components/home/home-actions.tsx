'use client'

import type { MouseEvent } from 'react'
import Link from 'next/link'
import { useLocale } from '@/lib/i18n/locale-context'
import { CashIcon, Chevron, GOLD, TrophyIcon } from './home-bits'

// The two ways to start a night, side by side. Both belong to the group on
// screen, so there is never a "which group?" question. With fewer than two
// players they ask for players first.
export function HomeActions({
  groupId,
  canOpen,
  onNeedPlayers,
}: {
  groupId: string
  canOpen: boolean
  onNeedPlayers: () => void
}) {
  const { t } = useLocale()
  const ask = canOpen
    ? undefined
    : (e: MouseEvent) => {
        e.preventDefault()
        onNeedPlayers()
      }

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2.5">
        <Link
          href={`/groups/${groupId}/games/new`}
          onClick={ask}
          className="relative overflow-hidden rounded-[18px] p-4 min-h-[116px] flex flex-col justify-between text-black active:scale-[0.97] transition-transform"
          style={{ background: GOLD }}
        >
          <span className="home-shine" aria-hidden />
          <span className="w-11 h-11 rounded-xl bg-black/10 flex items-center justify-center">
            <CashIcon />
          </span>
          <span className="block text-[17px] font-semibold leading-tight">{t.home.cashTable}</span>
        </Link>

        <Link
          href={`/groups/${groupId}/tournaments/new`}
          onClick={ask}
          className="relative overflow-hidden rounded-[18px] p-4 min-h-[116px] flex flex-col justify-between text-accent border border-accent/45 active:scale-[0.97] transition-transform"
          style={{ background: 'linear-gradient(160deg, #1f1b10 0%, #151515 70%)' }}
        >
          <span className="w-11 h-11 rounded-xl bg-accent/12 flex items-center justify-center">
            <TrophyIcon />
          </span>
          <span className="block text-[17px] font-semibold leading-tight">{t.home.tournament}</span>
        </Link>
      </div>
      {!canOpen && (
        <p className="text-sm text-text-muted text-center">{t.home.needTwoPlayers}</p>
      )}
    </div>
  )
}

// Something is already running here, and the other kind of night can open
// beside it: a tournament next to the cash table, or the other way round.
// The running one keeps going; this only adds another.
export function ParallelStart({
  groupId,
  kinds,
  canOpen,
}: {
  groupId: string
  kinds: ('cash' | 'tournament')[]
  canOpen: boolean
}) {
  const { t } = useLocale()
  if (!canOpen || kinds.length === 0) return null
  return (
    <div className="rounded-xl bg-surface border border-border/80 overflow-hidden divide-y divide-border/80">
      {kinds.map((kind) => (
        <Link
          key={kind}
          href={kind === 'cash' ? `/groups/${groupId}/games/new` : `/groups/${groupId}/tournaments/new`}
          className="flex items-center gap-3 px-4 py-3 min-h-[56px] active:bg-surface-elevated/80 transition-colors"
        >
          <span
            className={`w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 ${
              kind === 'cash' ? 'bg-positive/12 text-positive' : 'bg-accent/12 text-accent'
            }`}
          >
            {kind === 'cash' ? <CashIcon className="w-[18px] h-[18px]" /> : <TrophyIcon className="w-[18px] h-[18px]" />}
          </span>
          <span className="flex-1 min-w-0 text-[15px] font-medium text-text-primary">
            {kind === 'cash' ? t.home.parallelCash : t.home.parallelTournament}
          </span>
          <Chevron className="text-text-secondary shrink-0" />
        </Link>
      ))}
    </div>
  )
}
