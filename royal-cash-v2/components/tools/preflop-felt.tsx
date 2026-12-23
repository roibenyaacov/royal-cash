'use client'

import type { ReactNode } from 'react'
import { fill } from '@/lib/i18n/fill'
import { useLocale } from '@/lib/i18n/locale-context'
import {
  ACTION_COLOR,
  SEATS,
  SEAT_LABELS,
  rankFace,
  seatsBefore,
  type Advice,
  type Seat,
  type TableAction,
} from '@/lib/poker/preflop-table'

// Clockwise from the top, the way the action moves. Percent of the table box.
const SPOTS: Record<Seat, [number, number]> = {
  UTG: [50, 8],
  UTG1: [86, 22],
  LJ: [91, 50],
  HJ: [86, 78],
  CO: [50, 92],
  BTN: [14, 78],
  SB: [9, 50],
  BB: [14, 22],
}

// The low table, so the full chart fits on the screen with it.
const LOW_TOP: Partial<Record<Seat, number>> = { UTG: 12, UTG1: 28, HJ: 72, CO: 88, BTN: 72, BB: 28 }

type FeltProps = {
  seat: Seat | null
  raiser: Seat | null
  /** Someone raised and it is not known who: the seats before are lit to be tapped. */
  asksRaiser?: boolean
  ranks: string[]
  suited: boolean | null
  /** Left out, the seats only show the situation. */
  onSeat?: (seat: Seat) => void
  /** A lower table, with the answer beside the cards. */
  low?: boolean
  /** Sits in the free corner of the table. */
  corner?: ReactNode
  /** Under the cards. */
  children: ReactNode
}

/** The table itself: eight seats around the felt, with the hand in the middle. */
export function PreflopFelt({
  seat,
  raiser,
  asksRaiser = false,
  ranks,
  suited,
  onSeat,
  low = false,
  corner,
  children,
}: FeltProps) {
  const { t } = useLocale()
  const before = seat ? seatsBefore(seat) : []

  return (
    <div dir="ltr" className={`relative mx-auto w-full max-w-[360px] ${low ? 'h-[230px]' : 'h-[330px]'}`}>
      {/* The same felt and gold rail as the game table */}
      <div className="absolute inset-x-[30px] inset-y-[26px] rounded-full p-1.5 bg-gradient-to-b from-[#caa85a] via-[#9a7c3a] to-[#6b5421] shadow-[0_8px_30px_rgba(0,0,0,0.5)]">
        <div className="h-full w-full rounded-full border border-black/40 bg-[radial-gradient(ellipse_at_50%_38%,#56565d_0%,#3a3a40_52%,#26262b_100%)] shadow-[inset_0_2px_22px_rgba(0,0,0,0.45)]" />
      </div>

      {SEATS.map((s) => {
        const didRaise = s === raiser
        const look =
          s === seat
            ? 'bg-accent border-[#f0dc9c] text-black'
            : didRaise
              ? 'bg-[#14532d] border-positive text-text-primary'
              : before.includes(s)
                ? asksRaiser
                  ? 'bg-surface border-positive text-text-primary'
                  : 'bg-[#151515] border-[#37322a] text-[#8f8f94]'
                : 'bg-surface border-[#9a7c3a] text-text-primary'
        return (
          <button
            key={s}
            type="button"
            disabled={!onSeat}
            onClick={() => onSeat?.(s)}
            aria-pressed={s === seat}
            aria-label={
              didRaise
                ? fill(t.tools.preflopRaisedLabel, { seat: SEAT_LABELS[s] })
                : SEAT_LABELS[s]
            }
            className={`absolute z-10 ${low ? 'h-[52px] w-[52px]' : 'h-[60px] w-[60px]'} -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${low ? 'text-sm tracking-tighter' : 'text-[15px]'} font-bold transition-colors ${look}`}
            style={{ left: `${SPOTS[s][0]}%`, top: `${(low && LOW_TOP[s]) || SPOTS[s][1]}%` }}
          >
            {SEAT_LABELS[s]}
            {s === 'BTN' && (
              <span
                aria-hidden
                className="absolute -bottom-1.5 -right-2 h-6 w-6 rounded-full bg-white text-center text-sm leading-6 text-black"
              >
                D
              </span>
            )}
          </button>
        )
      })}

      {corner}

      <div
        aria-live="polite"
        className={`pointer-events-none absolute inset-0 m-auto flex items-center justify-center gap-2.5 text-center ${
          low ? 'h-[130px] w-[230px]' : 'h-[190px] w-[176px] flex-col'
        }`}
      >
        {seat && (
          <div className="flex gap-1.5">
            {[0, 1].map((i) => (
              <PlayingCard
                key={i}
                rank={ranks[i]}
                suit={suited === null ? null : suited || i === 0 ? '♠' : '♥'}
              />
            ))}
          </div>
        )}
        <div className="flex min-w-0 flex-col items-center gap-1.5">{children}</div>
      </div>
    </div>
  )
}

/** The answer: a full badge, or a dashed one when the hand is close. */
export function PreflopVerdict({ advice, children }: { advice: Advice; children?: ReactNode }) {
  const { t } = useLocale()
  const actionName: Record<TableAction, string> = {
    raise: t.tools.raise,
    call: t.tools.call,
    check: t.tools.check,
    fold: t.tools.fold,
  }

  return (
    <>
      <span
        className={`rounded-[14px] border-2 px-5 py-1.5 text-[28px] font-extrabold leading-tight ${
          advice.orElse ? 'border-dashed bg-bg' : 'text-black'
        }`}
        style={
          advice.orElse
            ? { borderColor: ACTION_COLOR[advice.action], color: ACTION_COLOR[advice.action] }
            : { borderColor: ACTION_COLOR[advice.action], background: ACTION_COLOR[advice.action] }
        }
      >
        {actionName[advice.action]}
      </span>
      {advice.orElse && (
        <span dir="auto" className="text-[15px] leading-snug text-text-primary">
          {fill(t.tools.preflopClose, { other: actionName[advice.orElse] })}
        </span>
      )}
      {children}
    </>
  )
}

function PlayingCard({ rank, suit }: { rank?: string; suit: '♠' | '♥' | null }) {
  if (!rank) {
    return <span className="h-[60px] w-[44px] rounded-md border-2 border-dashed border-[#8a8a90]" />
  }
  return (
    <span
      className={`flex h-[60px] w-[44px] flex-col items-center justify-center rounded-md bg-[#f7f5ef] text-2xl font-extrabold leading-none ${
        suit === '♥' ? 'text-[#c22727]' : 'text-[#141414]'
      }`}
    >
      {rankFace(rank)}
      {suit && <span className="text-xl leading-none">{suit}</span>}
    </span>
  )
}
