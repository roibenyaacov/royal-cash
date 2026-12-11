import { describe, expect, it } from 'vitest'
import { moveSeat } from './use-seat-arrange'

describe('moveSeat', () => {
  const ids = ['a', 'b', 'c', 'd']
  it('moves forward and shifts the rest back', () => {
    expect(moveSeat(ids, 'a', 2)).toEqual(['b', 'c', 'a', 'd'])
  })
  it('moves backward and shifts the rest forward', () => {
    expect(moveSeat(ids, 'd', 0)).toEqual(['d', 'a', 'b', 'c'])
  })
  it('returns the same array for a no-op or a bad index', () => {
    expect(moveSeat(ids, 'b', 1)).toBe(ids)
    expect(moveSeat(ids, 'z', 1)).toBe(ids)
    expect(moveSeat(ids, 'a', 9)).toBe(ids)
  })
})
