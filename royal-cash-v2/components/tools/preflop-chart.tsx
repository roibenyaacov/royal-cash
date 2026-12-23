'use client'

import { useLocale } from '@/lib/i18n/locale-context'
import { RANK_LABELS, getHandKey } from '@/lib/poker/preflop-data'
import {
  ACTION_COLOR,
  preflopAdvice,
  rankFace,
  tableActions,
  type Seat,
  type TableAction,
} from '@/lib/poker/preflop-table'

type Props = {
  seat: Seat
  /** The seat that raised, or null when nobody did. */
  raiser: Seat | null
  /** False while it is still unknown who raised: the squares stay blank. */
  ready: boolean
  suited: boolean
  hand: string | null
  onPick: (high: string, low: string) => void
}

const split = (a: TableAction, b: TableAction) =>
  `linear-gradient(135deg, ${ACTION_COLOR[a]} 50%, ${ACTION_COLOR[b]} 50%)`

/**
 * Every hand of one kind, suited or not, each of them once: the high card
 * starts the row and the low card is above. Tapping a square picks that hand.
 */
export function PreflopChart({ seat, raiser, ready, suited, hand, onPick }: Props) {
  const { t } = useLocale()
  const names: Record<TableAction, string> = {
    raise: t.tools.raise,
    call: t.tools.call,
    check: t.tools.check,
    fold: t.tools.fold,
  }

  const actions = tableActions(seat, raiser)

  return (
    <div dir="ltr" className="relative">
      <div className="grid grid-cols-[20px_repeat(13,minmax(0,1fr))] gap-[2px]">
        {RANK_LABELS.map((r, j) => (
          <span
            key={r}
            className="text-center text-sm font-bold text-text-secondary"
            style={{ gridColumn: j + 2, gridRow: 1 }}
          >
            {rankFace(r)}
          </span>
        ))}
        {RANK_LABELS.map((high, i) => [
          <span
            key={high}
            className="self-center text-center text-sm font-bold text-text-secondary"
            style={{ gridColumn: i + 1, gridRow: i + 2 }}
          >
            {rankFace(high)}
          </span>,
          ...RANK_LABELS.slice(i).map((low, k) => {
            const j = i + k
            const key = suited ? getHandKey(i, j) : getHandKey(j, i)
            const advice = ready ? preflopAdvice(seat, raiser, key) : null
            return (
              <button
                key={key}
                type="button"
                aria-pressed={key === hand}
                aria-label={advice ? `${key} ${names[advice.action]}` : key}
                onClick={() => onPick(high, low)}
                className={`h-[20px] rounded-[4px] ${
                  key === hand ? 'relative z-10 outline outline-[3px] outline-white' : ''
                }`}
                style={{
                  gridColumn: j + 2,
                  gridRow: i + 2,
                  background: !advice
                    ? 'var(--color-surface-elevated)'
                    : advice.orElse
                      ? split(advice.action, advice.orElse)
                      : ACTION_COLOR[advice.action],
                }}
              />
            )
          }),
        ])}
      </div>

      {/* The corner no hand uses */}
      <div
        dir="auto"
        className="absolute bottom-0 left-0 flex flex-col gap-1 text-sm leading-5 text-text-secondary"
      >
        {actions.toReversed().map((a) => (
          <Key key={a} background={ACTION_COLOR[a]}>
            {names[a]}
          </Key>
        ))}
        <Key background={split('raise', actions[0])}>{t.tools.preflopCloseShort}</Key>
      </div>
    </div>
  )
}

function Key({ background, children }: { background: string; children: string }) {
  return (
    <span dir="ltr" className="flex items-center gap-1.5">
      <span className="h-3.5 w-3.5 rounded-[4px]" style={{ background }} />
      {children}
    </span>
  )
}
