// The opening charts on the landing page, drawn from the same ranges the
// preflop table answers from. A hand the charts disagree about is shown the
// way it leans.
// Grid is 13×13: RANK_LABELS[0]=A … RANK_LABELS[12]=2
// Cell (i,j): i===j pair | i<j suited | i>j offsuit

import { preflopAdvice } from './preflop-table'

export type PreflopAction = 'R' | 'F'

/** 8-max RFI positions (BB excluded — defense only). */
export type Position = 'UTG' | 'UTG1' | 'LJ' | 'HJ' | 'CO' | 'BTN' | 'SB'

export const POSITIONS: Position[] = [
  'UTG',
  'UTG1',
  'LJ',
  'HJ',
  'CO',
  'BTN',
  'SB',
]

export const POSITION_LABELS: Record<Position, string> = {
  UTG: 'UTG',
  UTG1: 'UTG+1',
  LJ: 'LJ',
  HJ: 'HJ',
  CO: 'CO',
  BTN: 'BTN',
  SB: 'SB',
}

export const RANK_LABELS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2']

function buildHandKey(i: number, j: number): string {
  const r = RANK_LABELS
  if (i === j) return r[i] + r[j]
  if (i < j) return r[i] + r[j] + 's'
  return r[j] + r[i] + 'o'
}

function buildCharts(): Record<Position, PreflopAction[][]> {
  const charts = {} as Record<Position, PreflopAction[][]>
  for (const pos of POSITIONS) {
    charts[pos] = RANK_LABELS.map((_, i) =>
      RANK_LABELS.map((_, j) =>
        preflopAdvice(pos, null, buildHandKey(i, j))?.action === 'raise' ? 'R' : 'F',
      ),
    )
  }
  return charts
}

export const PREFLOP_CHARTS: Record<Position, PreflopAction[][]> = buildCharts()

export function getHandKey(i: number, j: number): string {
  return buildHandKey(i, j)
}

/** Share of all 1,326 starting hands: a pair is 6 of them, suited 4, offsuit 12. */
export function countRaisePercent(grid: PreflopAction[][]): number {
  let raise = 0
  grid.forEach((row, i) =>
    row.forEach((cell, j) => {
      if (cell === 'R') raise += i === j ? 6 : i < j ? 4 : 12
    }),
  )
  return Math.round((raise / 1326) * 100)
}
