import { describe, expect, it } from 'vitest'
import { openSeat, stillPlaying } from './open-seat'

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

describe('stillPlaying', () => {
  const now = Date.parse('2026-12-23T22:00:00Z')
  const ids = (list: { id: string }[]) => list.map((g) => g.id)

  it('ignores a table nobody closed', () => {
    const list = [
      { id: 'tonight', created_at: '2026-12-23T11:00:00Z' },
      { id: 'forgotten', created_at: '2026-12-23T09:00:00Z' },
      { id: 'july', created_at: '2026-07-01T18:00:00Z' },
    ]
    expect(ids(stillPlaying(list, new Map(), now))).toEqual(['tonight'])
  })

  it('counts a tournament from when its clock started', () => {
    const list = [{ id: 't', created_at: '2026-12-16T18:00:00Z' }]
    expect(ids(stillPlaying(list, new Map([['t', '2026-12-23T20:00:00Z']]), now))).toEqual(['t'])
    expect(ids(stillPlaying(list, new Map([['t', '2026-12-17T20:00:00Z']]), now))).toEqual([])
  })
})
