import { describe, expect, it } from 'vitest'
import { PREFLOP_CHARTS, POSITIONS, RANK_LABELS, countRaisePercent, getHandKey } from './preflop-data'
import { BIG_BLIND_UNRAISED, OPEN_RANGES, VS_RAISE_RANGES, type SpotRange } from './preflop-ranges'
import { SEATS, handKey, preflopAdvice, seatsBefore } from './preflop-table'
import { parseRangeString } from './preflop-range-parser'

const ALL_HANDS = RANK_LABELS.flatMap((_, i) => RANK_LABELS.map((_, j) => getHandKey(i, j)))

const spots: [string, SpotRange][] = [
  ...Object.entries(OPEN_RANGES),
  ['BB unraised', BIG_BLIND_UNRAISED],
  ...SEATS.flatMap((s) =>
    seatsBefore(s).map((r): [string, SpotRange] => [`${s} v ${r}`, VS_RAISE_RANGES[s]![r]!]),
  ),
]

describe('preflop ranges', () => {
  it('cover all 36 spots, each hand listed at most once', () => {
    expect(spots).toHaveLength(36)
    for (const [name, range] of spots) {
      const hands = Object.values(range).flatMap((r) => Object.keys(parseRangeString(r)))
      expect(new Set(hands).size, name).toBe(hands.length)
      for (const h of hands) expect(ALL_HANDS, `${name} ${h}`).toContain(h)
    }
  })

  it('have no token the parser skips', () => {
    for (const [name, range] of spots) {
      for (const token of Object.values(range).flatMap((r) => r.split(', '))) {
        expect(Object.keys(parseRangeString(token)).length, `${name} ${token}`).toBeGreaterThan(0)
      }
    }
  })

  it('always raise aces and never play seven-deuce', () => {
    for (const seat of SEATS) {
      for (const raiser of [null, ...seatsBefore(seat)]) {
        expect(preflopAdvice(seat, raiser, 'AA')).toEqual({ action: 'raise' })
        expect(preflopAdvice(seat, raiser, '72o')).toEqual({
          action: seat === 'BB' && !raiser ? 'check' : 'fold',
        })
      }
    }
  })
})

describe('preflopAdvice', () => {
  it('tells suited from offsuit', () => {
    expect(preflopAdvice('CO', null, 'A5s')).toEqual({ action: 'raise' })
    expect(preflopAdvice('CO', null, 'A5o')).toEqual({ action: 'fold' })
    expect(preflopAdvice('CO', null, 'A7o')).toEqual({ action: 'fold', orElse: 'raise' })
  })

  it('changes when someone raised', () => {
    expect(preflopAdvice('CO', 'HJ', 'A5o')).toEqual({ action: 'fold' })
    expect(preflopAdvice('BB', 'UTG1', '99')).toEqual({ action: 'call' })
  })

  it('never folds the big blind when nobody raised', () => {
    const advice = ALL_HANDS.map((h) => preflopAdvice('BB', null, h)!)
    expect(advice.every((a) => a.action === 'raise' || a.action === 'check')).toBe(true)
    expect(preflopAdvice('BB', null, '98s')).toEqual({ action: 'check', orElse: 'raise' })
  })

  it('has no answer for spots that cannot happen', () => {
    expect(preflopAdvice('LJ', 'CO', 'AA')).toBeNull()
    expect(preflopAdvice('CO', 'CO', 'AA')).toBeNull()
  })

  it('corrects the hands the research found wrong', () => {
    expect(preflopAdvice('UTG', null, 'A5s')?.action).toBe('raise')
    expect(preflopAdvice('UTG', null, 'KQo')?.action).toBe('raise')
    expect(preflopAdvice('UTG', null, 'T9s')?.action).toBe('fold')
    expect(preflopAdvice('LJ', null, '87s')?.action).toBe('fold')
    expect(preflopAdvice('HJ', null, '76s')?.action).toBe('fold')
  })
})

describe('handKey', () => {
  it('puts the higher card first', () => {
    expect(handKey('5', 'A', true)).toBe('A5s')
    expect(handKey('T', 'K', false)).toBe('KTo')
    expect(handKey('9', '9', false)).toBe('99')
  })
})

describe('countRaisePercent', () => {
  const grid = (keep: (i: number, j: number) => boolean) =>
    RANK_LABELS.map((_, i) => RANK_LABELS.map((_, j) => (keep(i, j) ? ('R' as const) : ('F' as const))))

  it('counts combinations, not squares of the grid', () => {
    expect(countRaisePercent(grid(() => true))).toBe(100)
    expect(countRaisePercent(grid((i, j) => i === j))).toBe(6) // 78 of 1,326
    expect(countRaisePercent(grid((i, j) => i > j))).toBe(71) // 936 of 1,326
  })

  it('opens wider the closer the seat is to the button', () => {
    const shares = POSITIONS.slice(0, 6).map((p) => countRaisePercent(PREFLOP_CHARTS[p]))
    expect(shares).toEqual([...shares].sort((a, b) => a - b))
  })
})
