'use client'

import { PlayerAvatar } from '@/components/games/player-avatar'
import type { TourPlayer } from './tour-player'

/** Faces to tap, four in a row. The chosen ones wear a gold ring. */
export function PlayerGrid({
  ids,
  people,
  selected = [],
  disabled,
  onPick,
}: {
  ids: string[]
  people: Map<string, TourPlayer>
  selected?: string[]
  disabled?: boolean
  onPick: (id: string) => void
}) {
  return (
    <div className="grid grid-cols-4 gap-x-1 gap-y-3.5">
      {ids.map((id) => {
        const p = people.get(id)
        const on = selected.includes(id)
        return (
          <button
            key={id}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onPick(id)}
            className="min-w-0 flex flex-col items-center gap-1 active:scale-95 transition-transform disabled:opacity-60"
          >
            <span className={`rounded-full border-2 p-[3px] ${on ? 'border-accent' : 'border-transparent'}`}>
              <PlayerAvatar playerId={p?.avatarSeed ?? id} imageUrl={p?.imageUrl} name={p?.name} size={58} />
            </span>
            <span className={`w-full truncate text-center text-base ${on ? 'text-accent' : ''}`}>{p?.name ?? ''}</span>
          </button>
        )
      })}
    </div>
  )
}
