import { describe, expect, it } from 'vitest'
import { openSeat } from './open-seat'

const games = [{ id: 'g1' }, { id: 'g2' }]
const at = (game_id: string, player_id: string) => ({ game_id, player_id })

describe('openSeat', () => {
  it('finds the game the user sits in', () => {
    expect(openSeat(games, [at('g2', 'me')], [])).toEqual({ id: 'g2' })
  })

  it('ignores live games the user is not seated in', () => {
    expect(openSeat(games, [], [])).toBeNull()
  })

  it('opens once the user cashed out or busted', () => {
    expect(openSeat(games, [at('g1', 'me')], [at('g1', 'me')])).toBeNull()
  })

  it('still counts a second table after leaving the first', () => {
    expect(openSeat(games, [at('g1', 'me'), at('g2', 'me')], [at('g1', 'me')])).toEqual({ id: 'g2' })
  })
})
