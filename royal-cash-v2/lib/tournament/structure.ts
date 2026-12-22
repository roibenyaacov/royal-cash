import type { TournamentLevel } from './types'

export type Pace = 'fast' | 'regular' | 'long'

export const PACES: Record<Pace, { minutes: number; stack: number }> = {
  fast: { minutes: 10, stack: 5_000 },
  regular: { minutes: 15, stack: 10_000 },
  long: { minutes: 20, stack: 15_000 },
}

export const STACKS = [5_000, 10_000, 15_000, 20_000] as const
export const BREAK_MINUTES = [5, 10, 15, 20, 30] as const
export const MAX_BREAKS = 3
export const DEFAULT_REBUY_LEVEL = 4

// Small blinds; the big blind is always double.
const SMALLS_5K = [25, 50, 75, 100, 150, 200, 300, 400, 500, 600, 800, 1000, 1500, 2000, 3000]
const SMALLS_10K = [50, 75, 100, 150, 200, 300, 400, 500, 600, 800, 1000, 1500, 2000, 3000, 4000]

/** Break number → the play levels a break follows. */
const BREAK_AFTER: Record<number, number[]> = { 0: [], 1: [4], 2: [4, 8], 3: [4, 7, 10] }

export function buildLevels(
  stack: number,
  levelMinutes: number,
  breaks: number,
  breakMinutes: number,
): TournamentLevel[] {
  const smalls =
    stack <= 5_000 ? SMALLS_5K : stack >= 20_000 ? SMALLS_10K.map((s) => s * 2) : SMALLS_10K
  const after = new Set(BREAK_AFTER[breaks] ?? [])
  return smalls.flatMap((small, i): TournamentLevel[] => {
    const level: TournamentLevel = {
      kind: 'level',
      duration_sec: levelMinutes * 60,
      small_blind: small,
      big_blind: small * 2,
    }
    return after.has(i + 1)
      ? [level, { kind: 'break', duration_sec: breakMinutes * 60, small_blind: null, big_blind: null }]
      : [level]
  })
}

const LADDER = [1, 1.5, 2, 3, 4, 5, 6, 8]

/** The level to add after the last one: the next step of the usual ladder. */
export function nextLevel(last: TournamentLevel): TournamentLevel {
  const small = last.small_blind ?? 50
  let next = small * 2
  search: for (let unit = 10 ** Math.floor(Math.log10(small)); ; unit *= 10) {
    for (const step of LADDER) {
      if (step * unit > small && Number.isInteger(step * unit)) {
        next = step * unit
        break search
      }
    }
  }
  return { kind: 'level', duration_sec: last.duration_sec, small_blind: next, big_blind: next * 2 }
}

/** Play time (ms) from the start until `index` begins. */
export function startMs(levels: TournamentLevel[], index: number): number {
  let ms = 0
  for (let i = 0; i < index; i++) ms += levels[i].duration_sec * 1000
  return ms
}

/** 1-based number of each play level; null on breaks. */
export function levelNumbers(levels: TournamentLevel[]): (number | null)[] {
  let n = 0
  return levels.map((l) => (l.kind === 'level' ? ++n : null))
}

/** When re-entry closes: the end of play level `untilLevel`. Null = no re-entry. */
export function rebuyCloseMs(levels: TournamentLevel[], untilLevel: number | null): number | null {
  if (untilLevel == null) return null
  const index = levelNumbers(levels).indexOf(untilLevel)
  return index < 0 ? Infinity : startMs(levels, index + 1)
}

const EXPECTED_REBUYS = 0.2
/** Heads-up usually ends once the whole table is worth about this many big blinds. */
const BIG_BLINDS_AT_END = 30

/** Chips to expect in play: a fifth of the players buying again while re-entry is open. */
export function expectedChips(
  players: number,
  entries: number,
  stack: number,
  rebuyOpen: boolean,
): number {
  const likely = rebuyOpen ? players * (1 + EXPECTED_REBUYS) : 0
  return Math.max(entries, likely) * stack
}

/** Index of the level a tournament with this many chips is likely to end in. */
export function expectedLastIndex(levels: TournamentLevel[], chips: number): number {
  const index = levels.findIndex(
    (l) => l.kind === 'level' && (l.big_blind ?? 0) > chips / BIG_BLINDS_AT_END,
  )
  return index < 0 ? levels.length - 1 : index
}

/** Rounded to ten minutes, a half going down. */
export function roundToTen(minutes: number): number {
  return Math.max(10, Math.ceil(minutes / 10 - 0.5) * 10)
}

/** Expected length in minutes, breaks on the way included. */
export function estimateMinutes(levels: TournamentLevel[], chips: number): number {
  return roundToTen(startMs(levels, expectedLastIndex(levels, chips) + 1) / 60_000)
}

/** Percent per paid place when the host did not choose: matches tournament_prizes(). */
export function autoPercents(players: number): number[] {
  if (players <= 4) return [100]
  if (players <= 6) return [65, 35]
  return [50, 30, 20]
}
