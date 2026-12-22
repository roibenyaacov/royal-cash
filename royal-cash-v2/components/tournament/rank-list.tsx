'use client'

import { useLocale } from '@/lib/i18n/locale-context'
import { fill } from '@/lib/i18n/fill'
import { PlayerAvatar } from '@/components/games/player-avatar'
import { cardClass, ltr } from './bits'
import type { TourPlayer } from './tour-player'

/** The order so far; the last one needs no tap. */
export function withLast(ids: string[], ranking: string[]): string[] {
  const left = ids.filter((id) => !ranking.includes(id))
  return left.length === 1 && ranking.length > 0 ? [...ranking, left[0]] : ranking
}

/** Tapped in order, best first. */
export function RankList({
  ids,
  people,
  ranking,
  best,
  disabled,
  onChange,
}: {
  ids: string[]
  people: Map<string, TourPlayer>
  ranking: string[]
  /** The place the first tap gives. */
  best: number
  disabled?: boolean
  onChange: (ranking: string[]) => void
}) {
  const { t } = useLocale()
  const full = withLast(ids, ranking)
  return (
    <div className={cardClass}>
      {ids.map((id) => {
        const at = full.indexOf(id)
        const p = people.get(id)
        return (
          <button
            key={id}
            type="button"
            disabled={disabled}
            aria-pressed={at >= 0}
            onClick={() =>
              onChange(full.length === ids.length ? [id] : ranking.includes(id) ? ranking.filter((x) => x !== id) : [...ranking, id])
            }
            className={`w-full min-h-[60px] px-4 flex items-center gap-3 text-base text-start ${at === 0 ? 'bg-accent/15 text-accent font-semibold' : ''}`}
          >
            <PlayerAvatar playerId={p?.avatarSeed ?? id} imageUrl={p?.imageUrl} name={p?.name} size={34} />
            <span className="flex-1 min-w-0 truncate">{p?.name ?? ''}</span>
            {at >= 0 && <span className="tabular-nums">{fill(t.tour.place, { n: ltr(best + at) })}</span>}
          </button>
        )
      })}
    </div>
  )
}
