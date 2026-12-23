'use client'

import { useLocale } from '@/lib/i18n/locale-context'
import { RANK_LABELS, getHandKey } from '@/lib/poker/preflop-data'
import {
  ACTION_COLOR,
  preflopAdvice,
  rankFace,
  type Seat,
  type TableAction,
} from '@/lib/poker/preflop-table'

type Props = {
  seat: Seat
  /** The seat that raised, or null when everyone before folded. */
  raiser: Seat | null
  /** False while it is still unknown who raised: the squares stay blank. */
  ready: boolean
  hand: string | null
  onPick: (high: string, low: string, suited: boolean) => void
}

/** Every hand at once for the chosen seat. Tapping a square picks that hand. */
export function PreflopChart({ seat, raiser, ready, hand, onPick }: Props) {
  const { t } = useLocale()
  const names: Record<TableAction, string> = {
    raise: t.tools.raise,
    call: t.tools.call,
    fold: t.tools.fold,
  }

  return (
    <div>
      <div dir="ltr" className="grid grid-cols-[18px_repeat(13,minmax(0,1fr))] gap-[2px]">
        <span />
        {RANK_LABELS.map((r) => (
          <span key={r} className="text-center text-sm font-bold text-text-secondary">
            {rankFace(r)}
          </span>
        ))}
        {RANK_LABELS.map((row, i) => [
          <span
            key={row}
            className="self-center text-center text-sm font-bold text-text-secondary"
          >
            {rankFace(row)}
          </span>,
          ...RANK_LABELS.map((col, j) => {
            const key = getHandKey(i, j)
            const advice = ready ? preflopAdvice(seat, raiser, key) : null
            const color = advice && ACTION_COLOR[advice.action]
            return (
              <button
                key={key}
                type="button"
                aria-pressed={key === hand}
                aria-label={advice ? `${key} ${names[advice.action]}` : key}
                onClick={() => (i <= j ? onPick(row, col, i < j) : onPick(col, row, false))}
                className={`h-[26px] rounded-[4px] ${
                  key === hand ? 'relative z-10 outline outline-[3px] outline-white' : ''
                }`}
                style={{
                  background: !advice
                    ? 'var(--color-surface-elevated)'
                    : advice.orElse
                      ? `linear-gradient(135deg, ${color} 50%, ${ACTION_COLOR[advice.orElse]} 50%)`
                      : color!,
                }}
              />
            )
          }),
        ])}
      </div>
      <div className="mt-2.5 flex justify-center gap-5 text-sm text-text-secondary">
        {(['raise', 'call', 'fold'] as const).map((a) => (
          <span key={a} className="flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded-[4px]" style={{ background: ACTION_COLOR[a] }} />
            {names[a]}
          </span>
        ))}
      </div>
    </div>
  )
}
