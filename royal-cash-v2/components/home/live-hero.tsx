'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useLocale } from '@/lib/i18n/locale-context'
import { createClient } from '@/lib/supabase/client'
import { useGameRealtime } from '@/hooks/use-game-realtime'
import { getLiveGameSnapshot, type LiveGameSnapshot } from '@/lib/db/home'
import { PlayerAvatar } from '@/components/games/player-avatar'
import type { Currency } from '@/lib/domain/types'
import { CardsIcon, GOLD, money, useCountUp } from './home-bits'

export type HeroPlayer = { id: string; avatarSeed: string; imageUrl: string | null; name: string }

// A table is open in this group: it takes the top of the screen. The pot
// counts up on arrival and then follows every buy-in live, on the same
// realtime channel as the table itself.
export function LiveHero({
  gameId,
  groupId,
  currency,
  createdAt,
  initialSnapshot,
  seated,
}: {
  gameId: string
  groupId: string
  currency: Currency
  createdAt: string
  initialSnapshot: LiveGameSnapshot | null
  seated: HeroPlayer[]
}) {
  const { t } = useLocale()
  const [snapshot, setSnapshot] = useState(initialSnapshot)
  // The opening time is read in the viewer's own clock, so it waits for mount.
  const [openedAt, setOpenedAt] = useState('')
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpenedAt(new Date(createdAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }))
  }, [createdAt])
  const refresh = useCallback(() => {
    getLiveGameSnapshot(createClient(), gameId).then(setSnapshot).catch(() => {})
  }, [gameId])
  useGameRealtime(gameId, refresh)

  const pot = useCountUp(snapshot?.pot ?? 0)
  const symbol = t.currency[currency] ?? '₪'
  const shown = seated.slice(0, 6)
  const extra = (snapshot?.playerCount ?? seated.length) - shown.length

  return (
    <Link
      href={`/groups/${groupId}/games/${gameId}`}
      className="block relative overflow-hidden rounded-[20px] border border-accent/55 p-[18px] active:scale-[0.99] transition-transform"
      style={{
        background:
          'radial-gradient(120% 90% at 100% 0%, rgba(201,168,76,0.18) 0%, rgba(26,26,26,1) 55%)',
      }}
    >
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[13px] text-text-secondary">
          <CardsIcon className="w-4 h-4 text-accent" />
          {t.home.cashTable}
        </span>
        <span className="flex items-center gap-1.5 text-[12px] font-semibold text-positive bg-positive/10 px-2.5 py-1 rounded-full">
          <span className="home-ping w-[7px] h-[7px] rounded-full bg-positive" />
          {t.home.live}
        </span>
      </div>

      <p className="text-center text-[12px] text-text-secondary mt-3.5">{t.home.pot}</p>
      <p
        dir="ltr"
        className="text-center text-[46px] font-extrabold tracking-tight leading-[1.15] tabular-nums bg-clip-text text-transparent"
        style={{ backgroundImage: GOLD }}
      >
        {money(pot, symbol)}
      </p>

      <p className="flex justify-center gap-2 text-[13px] text-text-secondary mt-1">
        <span>
          <b className="text-text-primary font-semibold tabular-nums">{snapshot?.playerCount ?? seated.length}</b>{' '}
          {t.home.players}
        </span>
        {openedAt && (
          <>
            <span aria-hidden>·</span>
            <span>{t.home.openedAt.replace('{time}', openedAt)}</span>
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
          {extra > 0 && <span className="ms-1.5 text-[12px] text-text-muted">+{extra}</span>}
        </div>
      )}

      <span
        className="mt-4 h-[50px] rounded-xl flex items-center justify-center gap-2 text-[15px] font-extrabold text-[#1b1407]"
        style={{ background: GOLD }}
      >
        {t.home.backToTable}
        <svg viewBox="0 0 24 24" className="w-4 h-4 rtl:rotate-0 ltr:rotate-180" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M19 12H5M11 6l-6 6 6 6" />
        </svg>
      </span>
    </Link>
  )
}
