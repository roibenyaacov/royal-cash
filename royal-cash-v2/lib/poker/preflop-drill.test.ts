import { describe, expect, it } from 'vitest'
import { isRight, newDrill } from './preflop-drill'
import { handKey, preflopAdvice, seatsBefore } from './preflop-table'

// A small repeatable generator, so a failure can be run again.
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

describe('newDrill', () => {
  const random = seeded(7)
  const drills = Array.from({ length: 3000 }, () => newDrill(random))

  it('only asks about situations that can happen, with the table’s own answer', () => {
    for (const d of drills) {
      if (d.raiser) expect(seatsBefore(d.seat)).toContain(d.raiser)
      expect(d.advice).toEqual(preflopAdvice(d.seat, d.raiser, handKey(d.high, d.low, d.suited)))
    }
  })

  it('brings up every seat and every answer', () => {
    expect(new Set(drills.map((d) => d.seat)).size).toBe(8)
    expect(drills.some((d) => d.seat === 'BB' && !d.raiser)).toBe(true)
    for (const action of ['raise', 'call', 'fold']) {
      const share = drills.filter((d) => d.advice.action === action).length / drills.length
      expect(share, action).toBeGreaterThan(0.05)
      expect(share, action).toBeLessThan(0.6)
    }
  })
})

describe('isRight', () => {
  it('accepts both options of a close hand', () => {
    expect(isRight({ action: 'fold', orElse: 'call' }, 'call')).toBe(true)
    expect(isRight({ action: 'fold', orElse: 'call' }, 'raise')).toBe(false)
    expect(isRight({ action: 'raise' }, 'raise')).toBe(true)
    expect(isRight({ action: 'raise' }, 'call')).toBe(false)
  })
})
