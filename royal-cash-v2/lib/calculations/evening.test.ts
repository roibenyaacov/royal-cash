import { describe, expect, it } from 'vitest'
import type { Game, GameResult } from '@/lib/domain/types'
import { eveningRows, joinedEvenings } from './evening'

const result = (player_id: string, paid: number, got: number, expenses = 0) =>
  ({ player_id, total_buy_in: paid, cash_out: got, game_net: got - paid, final_balance: got - paid + expenses }) as GameResult

describe('eveningRows', () => {
  it('adds up what went in and came out, by kind of game', () => {
    const games = [
      { game: { kind: 'cash' } as Game, results: [result('oren', 50, 0, 150), result('dani', 50, 100)] },
      { game: { kind: 'cash' } as Game, results: [result('oren', 100, 80), result('dani', 50, 70)] },
      { game: { kind: 'tournament' } as Game, results: [result('oren', 100, 220)] },
    ]
    const oren = eveningRows(games).find((r) => r.playerId === 'oren')!
    expect(oren.cashMoney).toEqual({ paid: 150, got: 80 })
    expect(oren.tournamentMoney).toEqual({ paid: 100, got: 220 })
    expect(oren.cash! + oren.tournament! + oren.expenses).toBe(oren.net)
    expect(oren.net).toBe(200)
    expect(eveningRows(games).find((r) => r.playerId === 'dani')!.tournament).toBeNull()
  })
})

describe('joinedEvenings', () => {
  const game = (id: string, date: string, more: Partial<Game> = {}) =>
    ({ id, date, currency: 'ILS', status: 'closed', finalized_at: 'x', ...more }) as Game
  it('joins only what was settled as one', () => {
    const games = [
      game('a', '2026-12-24'), game('b', '2026-12-24'),
      game('c', '2026-12-17'), game('d', '2026-12-17'),
      game('e', '2026-12-10'), game('f', '2026-12-10', { finalized_at: null }),
      game('g', '2026-12-03'), game('h', '2026-12-03', { currency: 'USD' }),
    ]
    // c and d were settled each on its own; f is not saved; g and h are apart.
    expect(joinedEvenings(games, new Set(['b', 'c', 'd', 'e', 'g', 'h']))).toEqual([['a', 'b']])
  })
})
