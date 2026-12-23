import { RANK_LABELS, getHandKey } from './preflop-data'
import {
  SEATS,
  preflopAdvice,
  seatsBefore,
  type Advice,
  type Seat,
  type TableAction,
} from './preflop-table'

export type Drill = {
  seat: Seat
  /** The seat that raised, or null when nobody did. */
  raiser: Seat | null
  high: string
  low: string
  suited: boolean
  advice: Advice
}

const pick = <T>(list: T[], random: () => number): T => list[Math.floor(random() * list.length)]

/** A fold or check worth asking about: 9-4 offsuit teaches nothing. */
const tempting = (high: string, low: string, suited: boolean) =>
  suited || high === 'A' || RANK_LABELS.indexOf(low) <= RANK_LABELS.indexOf('8')

/**
 * A random situation. Real deals are mostly easy folds, so the right answer is
 * drawn first and then a hand that has it: every answer comes up often.
 */
export function newDrill(random: () => number = Math.random): Drill {
  const facing = random() < 0.5
  // Calling a raise is mostly a big blind play, so half the raises are met there.
  const seat =
    facing && random() < 0.5 ? 'BB' : pick(facing ? SEATS.slice(1) : [...SEATS], random)
  const raiser = facing ? pick(seatsBefore(seat), random) : null

  const hands: Record<TableAction, Drill[]> = { raise: [], call: [], check: [], fold: [] }
  RANK_LABELS.forEach((row, i) =>
    RANK_LABELS.forEach((col, j) => {
      const advice = preflopAdvice(seat, raiser, getHandKey(i, j))
      if (!advice) return
      const [high, low] = i <= j ? [row, col] : [col, row]
      const suited = i < j
      if (['fold', 'check'].includes(advice.action) && !tempting(high, low, suited)) return
      hands[advice.action].push({ seat, raiser, high, low, suited, advice })
    }),
  )
  return pick(pick(Object.values(hands).filter((h) => h.length > 0), random), random)
}

/** In a close hand both options count. */
export const isRight = (advice: Advice, answer: TableAction) =>
  answer === advice.action || answer === advice.orElse
