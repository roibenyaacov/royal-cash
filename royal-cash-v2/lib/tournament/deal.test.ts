import { describe, expect, it } from 'vitest'
import { byDeal, chipSplit, evenSplit, leftToSplit, setAmount } from './deal'

const sum = (list: number[]) => list.reduce((s, x) => s + x, 0)

describe('what is left to split', () => {
  it('leaves out the prize of a place already taken', () => {
    expect(leftToSplit([600, 360, 240], 3)).toBe(1200)
    expect(leftToSplit([600, 360, 240], 2)).toBe(960)
    expect(leftToSplit([500], 4)).toBe(500)
  })
})

describe('evenSplit', () => {
  it('hands out the remainder one by one', () => {
    expect(evenSplit(1200, 3)).toEqual([400, 400, 400])
    expect(evenSplit(500, 3)).toEqual([167, 167, 166])
  })
})

describe('chipSplit', () => {
  it('matches the known example', () => {
    expect(chipSplit([60_000, 40_000, 20_000], [600, 360, 240])).toEqual([462, 408, 330])
  })
  it('is even for even stacks and proportional for one prize', () => {
    expect(chipSplit([5000, 5000], [600, 400])).toEqual([500, 500])
    expect(chipSplit([3000, 1000], [400])).toEqual([300, 100])
  })
  it('always comes to the total', () => {
    for (const chips of [[1, 2, 3, 7], [99_999, 1], [10_000, 10_000, 10_000], [7, 0, 5]]) {
      expect(sum(chipSplit(chips, [333, 211, 77]))).toBe(leftToSplit([333, 211, 77], chips.length))
    }
  })
  it('manages ten players', () => {
    expect(sum(chipSplit(Array.from({ length: 10 }, (_, i) => i + 1), [50, 30, 20, 10, 9, 8, 7, 6, 5, 4]))).toBe(149)
  })
})

describe('setAmount', () => {
  it('spreads the rest over the others', () => {
    expect(setAmount([400, 400, 400], 0, 600, 1200)).toEqual([600, 300, 300])
  })
  it('keeps what was set by hand before', () => {
    expect(setAmount([600, 300, 300], 1, 400, 1200, [0])).toEqual([600, 400, 200])
  })
  it('lets go of it when nothing else can give', () => {
    expect(setAmount([700, 500], 1, 600, 1200, [0])).toEqual([600, 600])
    expect(sum(setAmount([600, 400, 200], 2, 900, 1200, [0, 1]))).toBe(1200)
  })
  it('stays inside the total', () => {
    expect(setAmount([400, 400, 400], 0, 5000, 1200)).toEqual([1200, 0, 0])
    expect(setAmount([1200, 0, 0], 0, 600, 1200)).toEqual([600, 300, 300])
  })
})

describe('byDeal', () => {
  it('puts the winner first, then the most money', () => {
    const prizes = [{ player_id: 'a', amount: 100 }, { player_id: 'b', amount: 300 }, { player_id: 'c', amount: 200 }]
    expect(byDeal({ prizes, winner_id: null })).toEqual(['b', 'c', 'a'])
    expect(byDeal({ prizes, winner_id: 'a' })).toEqual(['a', 'b', 'c'])
  })
})
