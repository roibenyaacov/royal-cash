import { describe, expect, it } from 'vitest'
import { toNightGames, type NightRow } from '@/lib/db/night'
import type { TournamentStatus } from '@/lib/db/tournaments'
import { awaitsOthers, eveningsToClose, nightDate, type NightGame } from './night'

const game = (id: string, stage: NightGame['stage'], extra: Partial<NightGame> = {}): NightGame => ({
  id,
  name: id,
  kind: 'cash',
  date: '2026-12-24',
  currency: 'ILS',
  stage,
  saved: false,
  ...extra,
})
const ids = (nights: NightGame[][]) => nights.map((n) => n.map((g) => g.id))

describe('eveningsToClose', () => {
  it('starts once one of two games is done', () => {
    expect(eveningsToClose([game('a', 'open'), game('b', 'open')])).toEqual([])
    expect(ids(eveningsToClose([game('a', 'closed'), game('b', 'open')]))).toEqual([['a', 'b']])
    expect(ids(eveningsToClose([game('a', 'over'), game('b', 'open')]))).toEqual([['a', 'b']])
  })
  it('leaves a game alone on its date, or in its currency, to its own screen', () => {
    expect(eveningsToClose([game('a', 'closed')])).toEqual([])
    expect(eveningsToClose([game('a', 'closed'), game('b', 'open', { date: '2026-12-23' })])).toEqual([])
    expect(eveningsToClose([game('a', 'closed'), game('b', 'open', { currency: 'USD' })])).toEqual([])
  })
  it('ends when every game is in the history', () => {
    const saved = { saved: true }
    expect(ids(eveningsToClose([game('a', 'closed', saved), game('b', 'closed')]))).toEqual([['a', 'b']])
    expect(eveningsToClose([game('a', 'closed', saved), game('b', 'closed', saved)])).toEqual([])
  })
})

it('awaitsOthers: only another game that is not closed', () => {
  expect(awaitsOthers([game('a', 'closed'), game('b', 'open')], 'a')).toBe(true)
  expect(awaitsOthers([game('a', 'closed'), game('b', 'over')], 'a')).toBe(true)
  expect(awaitsOthers([game('a', 'open'), game('b', 'closed')], 'a')).toBe(false)
})

describe('nightDate', () => {
  const at = (s: string) => Date.parse(`${s}Z`)
  const table = { date: '2026-12-24', start: at('2026-12-24T19:00'), closed: null }
  const late = { date: '2026-12-25', start: at('2026-12-25T00:30') }

  it('keeps a game after the UTC midnight in the evening that is still going', () => {
    expect(nightDate(late, [table])).toBe('2026-12-24')
    expect(nightDate(late, [{ ...table, closed: at('2026-12-24T23:50') }])).toBe('2026-12-24')
  })
  it('does not join an evening that ended, or a table forgotten open', () => {
    expect(nightDate(late, [{ ...table, closed: at('2026-12-24T21:00') }])).toBe('2026-12-25')
    expect(nightDate({ ...late, start: at('2026-12-25T18:00') }, [table])).toBe('2026-12-25')
    expect(nightDate(late, [{ ...table, date: '2026-12-23' }])).toBe('2026-12-25')
    expect(nightDate(late, [])).toBe('2026-12-25')
  })
})

it('toNightGames: a tournament nobody started is not part of the evening', () => {
  const row = (id: string, extra: Partial<NightRow>): NightRow => ({
    id,
    name: id,
    kind: 'tournament',
    date: '2026-12-24',
    currency: 'ILS',
    status: 'active',
    created_at: '',
    closed_at: null,
    finalized_at: null,
    ...extra,
  })
  const phase = (state: TournamentStatus['state']): TournamentStatus => ({ state, scheduledAt: null })
  const games = toNightGames(
    [row('lobby', {}), row('live', {}), row('ended', {}), row('table', { kind: 'cash' }), row('closed', { status: 'closed', finalized_at: 'x' })],
    new Map([['lobby', phase('lobby')], ['live', phase('paused')], ['ended', phase('finished')]]),
  )
  expect(games.map((g) => [g.id, g.stage, g.saved])).toEqual([
    ['live', 'open', false],
    ['ended', 'over', false],
    ['table', 'open', false],
    ['closed', 'closed', true],
  ])
})
