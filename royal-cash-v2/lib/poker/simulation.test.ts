import { describe, expect, it } from 'vitest'
import { makeCard } from './evaluator'
import { runSimulation } from './simulation'

const A = 12
const K = 11

describe('runSimulation — run it more than once', () => {
  const heroHole = [makeCard(A, 0), makeCard(A, 1)]
  const villainHoles = [[makeCard(K, 2), makeCard(K, 3)]]

  it('sums to one', () => {
    const r = runSimulation({ heroHole, villainHoles, board: [], gameType: 'holdem', runOuts: 2, iterations: 2000 })
    expect(r.win + r.tie + r.lose).toBeCloseTo(1, 6)
  })

  it('reports the chance to win at least one run, which grows with more runs', () => {
    const once = runSimulation({ heroHole, villainHoles, board: [], gameType: 'holdem', runOuts: 1, iterations: 6000 })
    const twice = runSimulation({ heroHole, villainHoles, board: [], gameType: 'holdem', runOuts: 2, iterations: 6000 })
    // AA vs KK is ~82% once; winning at least one of two boards is ~96%.
    expect(once.win).toBeGreaterThan(0.75)
    expect(once.win).toBeLessThan(0.88)
    expect(twice.win).toBeGreaterThan(once.win + 0.08)
    // ...and the villain has to win BOTH boards for hero to lose.
    expect(twice.lose).toBeLessThan(once.lose / 2)
  })

  it('is unaffected by run count once the board is complete', () => {
    const board = [makeCard(0, 0), makeCard(1, 1), makeCard(5, 2), makeCard(7, 3), makeCard(9, 0)]
    const r = runSimulation({ heroHole, villainHoles, board, gameType: 'holdem', runOuts: 3, iterations: 200 })
    expect(r.win).toBe(1)
  })
})
