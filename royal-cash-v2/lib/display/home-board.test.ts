import { describe, expect, it } from 'vitest'
import { buildBoard, summarizeNight, type Night } from './home-board'

const night = (gameId: string, results: [string, number, number?][]): Night => ({
  gameId,
  date: '2026-12-01',
  kind: 'cash',
  results: results.map(([playerId, net, buyIn = 100]) => ({ playerId, net, buyIn })),
})

// Newest first, as the database returns them.
const nights: Night[] = [
  night('g4', [['dani', 300], ['roi', -100], ['avi', -200]]),
  night('g3', [['dani', 150], ['roi', 250], ['avi', -400]]),
  night('g2', [['dani', 50], ['roi', -50]]),
  night('g1', [['dani', -400], ['roi', 900], ['avi', 100]]),
]

describe('buildBoard', () => {
  it('sums every night and sorts best first', () => {
    const board = buildBoard(nights)
    expect(board.map((r) => [r.playerId, r.net])).toEqual([
      ['roi', 1000],
      ['dani', 100],
      ['avi', -500],
    ])
  })

  it('keeps form oldest first and counts the current streak', () => {
    const dani = buildBoard(nights).find((r) => r.playerId === 'dani')!
    expect(dani.form).toEqual([-400, 50, 150, 300])
    expect(dani.streak).toBe(3)
    expect(buildBoard(nights).find((r) => r.playerId === 'roi')!.streak).toBe(0)
  })
})

describe('summarizeNight', () => {
  it('finds the winner and the pot', () => {
    expect(summarizeNight(night('g', [['a', -50, 150], ['b', 120, 100], ['c', -70, 200]]))).toMatchObject({
      winnerId: 'b',
      winnerNet: 120,
      pot: 450,
      players: 3,
    })
  })

  it('has no winner when nobody was up', () => {
    expect(summarizeNight(night('g', [['a', 0], ['b', 0]])).winnerId).toBeNull()
  })

  it('takes a tournament at its word', () => {
    const split = night('g', [['a', 300], ['b', 100], ['c', -400]])
    expect(summarizeNight({ ...split, winnerId: 'b' })).toMatchObject({ winnerId: 'b', winnerNet: 100, shared: false })
    expect(summarizeNight({ ...split, winnerId: null })).toMatchObject({ winnerId: null, winnerNet: 0, shared: true })
  })
})
