import { parseRangeString } from './preflop-range-parser'
import { OPEN_RANGES, VS_RAISE_RANGES, type SpotRange } from './preflop-ranges'

/** The eight seats in the order they act before the flop. */
export const SEATS = ['UTG', 'UTG1', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'] as const
export type Seat = (typeof SEATS)[number]

export const SEAT_LABELS: Record<Seat, string> = {
  UTG: 'UTG',
  UTG1: 'UTG+1',
  LJ: 'LJ',
  HJ: 'HJ',
  CO: 'CO',
  BTN: 'BTN',
  SB: 'SB',
  BB: 'BB',
}

export type TableAction = 'raise' | 'call' | 'fold'

export const ACTION_COLOR: Record<TableAction, string> = {
  raise: 'var(--color-positive)',
  call: '#60a5fa',
  fold: 'var(--color-negative)',
}

/** How a rank is written on a card. */
export const rankFace = (rank: string) => (rank === 'T' ? '10' : rank)

export type Advice = {
  action: TableAction
  /** Set when the charts disagree: `action` is only where they lean. */
  orElse?: TableAction
}

const ACTION: Record<string, TableAction> = { R: 'raise', C: 'call', F: 'fold' }

const RANK_ORDER = 'AKQJT98765432'

/** 'AKs', 'T9o', '77', whichever card was picked first. */
export function handKey(a: string, b: string, suited: boolean): string {
  if (a === b) return a + b
  const [high, low] = RANK_ORDER.indexOf(a) < RANK_ORDER.indexOf(b) ? [a, b] : [b, a]
  return `${high}${low}${suited ? 's' : 'o'}`
}

export const seatsBefore = (seat: Seat): Seat[] => SEATS.slice(0, SEATS.indexOf(seat))

const parsed = new Map<SpotRange, Map<string, Advice>>()

function adviceMap(range: SpotRange): Map<string, Advice> {
  let map = parsed.get(range)
  if (!map) {
    map = new Map()
    for (const [key, hands] of Object.entries(range)) {
      const advice: Advice =
        key === 'raise' || key === 'call'
          ? { action: key }
          : { action: ACTION[key[0]], orElse: ACTION[key[1]] }
      for (const hand of Object.keys(parseRangeString(hands))) map.set(hand, advice)
    }
    parsed.set(range, map)
  }
  return map
}

/**
 * What to do with `hand` in `seat`. `raiser` is the seat that raised, or null
 * when everyone before folded. Null for a spot that can't happen: a raise from
 * a seat that acts later, or a hand folded round to the big blind.
 */
export function preflopAdvice(seat: Seat, raiser: Seat | null, hand: string): Advice | null {
  const range = raiser
    ? VS_RAISE_RANGES[seat]?.[raiser]
    : seat === 'BB'
      ? undefined
      : OPEN_RANGES[seat]
  if (!range) return null
  return adviceMap(range).get(hand) ?? { action: 'fold' }
}
