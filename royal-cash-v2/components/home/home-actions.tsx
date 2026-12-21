'use client'

import Link from 'next/link'
import { useLocale } from '@/lib/i18n/locale-context'
import { CardsIcon, GOLD, TrophyIcon } from './home-bits'

// The two ways to start a night, side by side. Both belong to the group on
// screen, so there is never a "which group?" question. With fewer than two
// players they lead to the group page, where players are added.
export function HomeActions({ groupId, canOpen }: { groupId: string; canOpen: boolean }) {
  const { t } = useLocale()
  const cashHref = canOpen ? `/groups/${groupId}/games/new` : `/groups/${groupId}`
  const tourHref = canOpen ? `/groups/${groupId}/tournaments/new` : `/groups/${groupId}`

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2.5">
        <Link
          href={cashHref}
          className="relative overflow-hidden rounded-[18px] p-4 min-h-[128px] flex flex-col justify-between text-[#1b1407] active:scale-[0.97] transition-transform"
          style={{ background: GOLD }}
        >
          <span className="home-shine" aria-hidden />
          <span className="w-11 h-11 rounded-xl bg-black/10 flex items-center justify-center">
            <CardsIcon />
          </span>
          <span>
            <span className="block text-[18px] font-extrabold leading-tight">{t.home.cashTable}</span>
            <span className="block text-[12px] text-[#1b1407]/70 mt-0.5">{t.home.cashTableHint}</span>
          </span>
        </Link>

        <Link
          href={tourHref}
          className="relative overflow-hidden rounded-[18px] p-4 min-h-[128px] flex flex-col justify-between text-accent border border-accent/45 active:scale-[0.97] transition-transform"
          style={{ background: 'linear-gradient(160deg, #1f1b10 0%, #151515 70%)' }}
        >
          <span className="absolute top-3.5 end-3.5 text-[10px] font-bold bg-accent text-[#1b1407] px-2 py-0.5 rounded-full">
            {t.home.newBadge}
          </span>
          <span className="w-11 h-11 rounded-xl bg-accent/12 flex items-center justify-center">
            <TrophyIcon />
          </span>
          <span>
            <span className="block text-[18px] font-extrabold leading-tight">{t.home.tournament}</span>
            <span className="block text-[12px] text-accent/60 mt-0.5">{t.home.tournamentHint}</span>
          </span>
        </Link>
      </div>
      {!canOpen && (
        <p className="text-xs text-text-muted text-center">{t.home.needTwoPlayers}</p>
      )}
    </div>
  )
}
