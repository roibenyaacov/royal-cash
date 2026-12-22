'use client'

import { useLocale } from '@/lib/i18n/locale-context'
import type { Currency } from '@/lib/domain/types'
import { PlayerAvatar } from '@/components/games/player-avatar'
import { GOLD, TrophyIcon } from '@/components/home/home-bits'
import { cash } from './bits'
import type { TourPlayer } from './tour-player'

/** First in the middle, second before it, third after it. */
const ORDER = [2, 1, 3]
const HEIGHT = [1, 0.62, 0.45]

/** Up to three steps, each with its prize, and with faces once they are won. */
export function Podium({
  prizes,
  places,
  top,
  currency,
  winners,
}: {
  prizes: number[]
  /** How many steps to show. */
  places: number
  /** Height of the first step. The others follow it. */
  top: number
  currency: Currency
  winners?: (TourPlayer | undefined)[]
}) {
  const { t } = useLocale()
  return (
    <div className="flex items-end justify-center gap-1.5 border-b border-border">
      {ORDER.filter((place) => place <= places).map((place) => {
        const first = place === 1
        const who = winners?.[place - 1]
        const prize = prizes[place - 1] ?? 0
        return (
          <div key={place} className={`flex flex-col items-center min-w-0 ${winners ? 'flex-1 max-w-[120px]' : 'w-[88px]'}`}>
            {winners && (
              <>
                {first && <TrophyIcon className="w-6 h-6 text-accent mb-1" />}
                <span className={first ? 'rounded-full border-2 border-accent p-[3px]' : ''}>
                  <PlayerAvatar
                    playerId={who?.avatarSeed ?? String(place)}
                    imageUrl={who?.imageUrl}
                    name={who?.name}
                    size={first ? 78 : 58}
                  />
                </span>
                <span className="w-full truncate text-center text-base font-semibold mt-1">{who?.name ?? ''}</span>
              </>
            )}
            <span
              className={`font-bold tabular-nums mb-1.5 min-h-6 ${first ? 'text-lg text-accent' : 'text-base'}`}
            >
              {prize > 0 && cash(prize, t, currency)}
            </span>
            <div
              className={`w-full rounded-t-[10px] flex justify-center pt-2 text-lg font-bold leading-none motion-safe:transition-[height] duration-500 ${
                first ? 'text-black' : 'bg-surface-elevated'
              }`}
              style={{ height: Math.max(30, Math.round(top * HEIGHT[place - 1])), background: first ? GOLD : undefined }}
            >
              {place}
            </div>
          </div>
        )
      })}
    </div>
  )
}
