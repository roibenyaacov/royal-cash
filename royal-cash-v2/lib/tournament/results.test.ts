import { describe, expect, it } from 'vitest'
import type { Expense, ExpenseParticipant, Game, GameResult, Settlement } from '@/lib/domain/types'
import {
  byClosing,
  eveningRows,
  eveningText,
  eveningTransfers,
  isMerged,
  isUnsettled,
  shouldMerge,
  squares,
  type EveningGame,
} from '@/lib/calculations/evening'
import { placeRows, settleTournament, stopMinutes, stops, tournamentText } from './results'
import type { TournamentEvent, TournamentLevel, TournamentPlayer } from './types'

const player = (id: string, place: number, entries = 1): TournamentPlayer => ({
  player_id: id,
  entries,
  out: place > 1,
  busted_at: null,
  place,
})
const names = new Map([['a', 'אבי'], ['b', 'דני'], ['c', 'גל'], ['d', 'Yuval'], ['e', 'טל']])
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)

/** 8 players, 2 re-entries, ₪100: the example in the spec. */
const spec = {
  game_id: 'g',
  name: 'טורניר חמישי 24/12',
  currency: 'ILS' as const,
  buy_in: 100,
  prizes: [500, 300, 200],
  players: [player('h', 8), player('a', 1, 2), player('b', 2), player('c', 3, 2),
    player('d', 4), player('e', 5), player('f', 6), player('g', 7)],
}

const expense = (id: string, by: string, amount: number, shares: Record<string, number>) => ({
  expense: { id, game_id: 'g', paid_by_player_id: by, amount, description: id, split_type: 'equal_split',
    created_by: null, created_at: '' } as Expense,
  parts: Object.entries(shares).map(([p, owed]) => ({ id: `${id}${p}`, expense_id: id, player_id: p,
    amount_owed: owed })) as ExpenseParticipant[],
})

describe('tournament results', () => {
  it('matches the example in the spec', () => {
    const rows = placeRows(spec)
    expect(rows.map((r) => r.playerId).join('')).toBe('abcdefgh')
    expect(rows[0]).toEqual({ playerId: 'a', place: 1, entries: 2, paid: 200, prize: 500, net: 300 })
    expect(rows[2].net).toBe(0)
    expect(sum(rows.map((r) => r.net))).toBe(0)
  })

  it('adds expenses, still comes to zero, and the transfers square everyone', () => {
    const pizza = expense('pizza', 'd', 181, { a: 61, d: 60, e: 60 })
    const { results, transfers, errors } = settleTournament(spec, [pizza.expense], pizza.parts)
    expect(errors).toEqual([])
    expect(results.find((r) => r.player_id === 'd')?.final_balance).toBe(-100 + 121)
    expect(sum(results.map((r) => r.game_net))).toBe(0)
    expect(sum(results.map((r) => r.final_balance))).toBe(0)
    expect(squares(results.map((r) => ({ playerId: r.player_id, net: r.final_balance })), transfers)).toBe(true)
  })

  it('refuses prizes that do not add up to the pot, and an expense of someone who did not play', () => {
    expect(settleTournament({ ...spec, prizes: [500, 300] }, [], []).errors[0].code).toBe('cash_outs_must_equal_buy_ins')
    const x = expense('x', 'zzz', 10, { a: 10 })
    expect(settleTournament(spec, [x.expense], x.parts).errors[0].code).toBe('expense_payer_not_in_game')
  })

  it('handles a prize for every place and two players', () => {
    const rows = placeRows({ buy_in: 33, prizes: [47, 19], players: [player('b', 2), player('a', 1)] })
    expect(rows.map((r) => r.net)).toEqual([14, -14])
  })

  it('writes the group message with paid places only', () => {
    const text = tournamentText(spec, [{ from: 'e', to: 'd', amount: 20 }], names).replace(/[\u200e\u200f]/g, '')
    expect(text).toContain('🏆 טורניר\n1. אבי – 500₪\n2. דני – 300₪\n3. גל – 200₪\n\n💸 העברות\nטל מעביר ל-Yuval: 20₪')
    expect(text).not.toContain('4.')
  })
})

describe('a split', () => {
  const player = (player_id: string, entries: number, place: number | null) =>
    ({ player_id, entries, place, out: place != null, busted_at: null }) as TournamentPlayer
  const base = {
    game_id: 'g', name: 'x', currency: 'ILS' as const, buy_in: 100, prizes: [350, 210, 140],
    players: [player('a', 2, null), player('b', 1, null), player('c', 1, 3), player('d', 3, 4)],
    deal: { prizes: [{ player_id: 'a', amount: 260 }, { player_id: 'b', amount: 300 }], winner_id: null as string | null },
  }
  it('gives each one what they agreed on, and the rest their place', () => {
    expect(placeRows(base).map((r) => [r.playerId, r.place, r.prize, r.net])).toEqual([
      ['b', null, 300, 200], ['a', null, 260, 60], ['c', 3, 140, 40], ['d', 4, 0, -300],
    ])
    const { results, errors } = settleTournament(base, [], [])
    expect(errors).toEqual([])
    expect(results.reduce((s, r) => s + r.final_balance, 0)).toBe(0)
  })
  it('puts a named winner first', () => {
    const rows = placeRows({ ...base, deal: { ...base.deal, winner_id: 'a' } })
    expect(rows.slice(0, 2).map((r) => [r.playerId, r.place, r.prize])).toEqual([['a', 1, 260], ['b', null, 300]])
  })
  it('says so in the message', () => {
    const text = tournamentText(base, [], new Map([['a', 'דני'], ['b', 'מאיה'], ['c', 'אורן'], ['d', 'גיא']]))
    expect(text).toContain('חלוקה')
    expect(text).not.toContain('1.')
  })
})

describe('breaks and pauses in the results', () => {
  const T = Date.parse('2026-12-24T18:30:00Z')
  const MIN = 60_000
  const level = (kind: TournamentLevel['kind'], min: number): TournamentLevel => ({
    kind, duration_sec: min * 60, small_blind: 1, big_blind: 2,
  })
  const levels = [level('level', 10), level('break', 5), level('level', 10)]
  let id = 0
  const at = (min: number, type: TournamentEvent['type'], payload = {}): TournamentEvent => ({
    id: ++id, command_id: null, type, payload, actor: null, undone_at: null,
    created_at: new Date(T + min * MIN).toISOString(),
  })
  const state = (end: number) => ({
    levels, started_at: new Date(T).toISOString(), finished_at: new Date(T + end * MIN).toISOString(),
  })
  const rel = (list: { kind: string; from: number; to: number }[]) =>
    list.map((s) => [s.kind, (s.from - T) / MIN, (s.to - T) / MIN])

  it('shows them where they were, moved by a pause before', () => {
    const s = stops(state(25), [at(0, 'start'), at(4, 'pause'), at(7, 'resume')])
    expect(rel(s)).toEqual([['pause', 4, 7], ['break', 13, 18]])
    expect([stopMinutes(s, 'pause'), stopMinutes(s, 'break')]).toEqual([3, 5])
  })

  it('leaves out the wait for the winner to be confirmed', () => {
    const s = stops(state(20), [at(0, 'start'), at(20, 'bust'), at(20, 'pause', { auto: true }), at(24, 'finish')])
    expect(rel(s)).toEqual([['break', 10, 15]])
  })

  it('counts a pause during a break once', () => {
    const s = stops(state(25), [at(0, 'start'), at(11, 'pause'), at(13, 'resume')])
    expect(rel(s)).toEqual([['break', 10, 17], ['pause', 11, 13]])
    expect([stopMinutes(s, 'pause'), stopMinutes(s, 'break')]).toEqual([2, 5])
  })

  it('ends a break that was skipped when it was skipped, and one the evening ended in', () => {
    expect(rel(stops(state(20), [at(0, 'start'), at(12, 'next', { shift_ms: 3 * MIN })]))).toEqual([['break', 10, 12]])
    expect(rel(stops(state(13), [at(0, 'start')]))).toEqual([['break', 10, 13]])
  })
})

describe('evening', () => {
  const game = (id: string, kind: Game['kind'], closed: string, over: Partial<Game> = {}) =>
    ({ id, kind, name: id, date: '2026-12-24', currency: 'ILS', closed_at: closed, ...over }) as Game
  const result = (id: string, net: number, food = 0) =>
    ({ player_id: id, game_net: net, final_balance: net + food }) as GameResult
  const pay = (from: string, to: string, amount: number) =>
    ({ from_player_id: from, to_player_id: to, amount }) as Settlement
  const tour: EveningGame = {
    game: game('t', 'tournament', '2026-12-24T22:00:00Z'),
    results: [result('a', 450, -20), result('b', -250, 40), result('c', -200, -20)],
    settlements: [],
  }
  const table: EveningGame = {
    game: game('k', 'cash', '2026-12-24T23:40:00Z'),
    results: [result('b', 300), result('d', -300)],
    settlements: [],
  }

  it('adds the games up per player', () => {
    const rows = eveningRows([tour, table])
    expect(rows.map((r) => [r.playerId, r.tournament, r.cash, r.expenses, r.net])).toEqual([
      ['a', 450, null, -20, 430],
      ['b', -250, 300, 40, 90],
      ['c', -200, null, -20, -220],
      ['d', null, -300, 0, -300],
    ])
    expect(sum(rows.map((r) => r.net))).toBe(0)
    expect(squares(rows, eveningTransfers(rows))).toBe(true)
  })

  it('knows a joined evening from games settled one by one', () => {
    const all = eveningTransfers(eveningRows([tour, table])).map((t) => pay(t.from, t.to, t.amount))
    const joined = [tour, { ...table, settlements: all }]
    expect(isMerged(joined)).toBe(true)
    expect(isUnsettled(joined)).toBe(false)
    const apart = [
      { ...tour, settlements: [pay('b', 'a', 210), pay('c', 'a', 220)] },
      { ...table, settlements: [pay('d', 'b', 300)] },
    ]
    expect(isMerged(apart)).toBe(false)
    expect(isUnsettled(apart)).toBe(false)
    expect(isUnsettled([tour, table])).toBe(true)
    expect(isMerged([joined[1]])).toBe(false)
  })

  it('leaves an old night that was settled game by game alone', () => {
    const apart = [
      { ...tour, settlements: [pay('b', 'a', 210), pay('c', 'a', 220)] },
      { ...table, settlements: [pay('d', 'b', 300)] },
    ]
    const at = (day: string) => Date.parse(`${day}T12:00:00Z`)
    expect(shouldMerge(apart, '2026-12-24', at('2026-12-25'))).toBe(true)
    expect(shouldMerge(apart, '2026-12-24', at('2027-01-20'))).toBe(false)
    expect(shouldMerge([tour, table], '2026-12-24', at('2027-01-20'))).toBe(true)
    expect(shouldMerge([tour], '2026-12-24', at('2026-12-24'))).toBe(false)
  })

  it('orders games by when they closed', () => {
    expect(byClosing([table, tour]).map((g) => g.game.id)).toEqual(['t', 'k'])
  })

  it('writes one message: tournament, cash, transfers', () => {
    const rows = eveningRows([tour, table])
    const base = { groupName: 'Poker Night', date: 'חמישי 24/12', currency: 'ILS' as const, tournaments: [spec],
      rows, transfers: eveningTransfers(rows), names }
    const text = eveningText({ ...base, updated: true })
    const plain = text.replace(/[\u200e\u200f]/g, '')
    expect(plain).toMatch(/^סיכום ערב מעודכן – Royal Cash\nPoker Night · חמישי 24\/12\n\n🏆 טורניר\n1\. אבי – 500₪/)
    expect(plain).toContain('♠️ קאש\nדני +300₪\nYuval -300₪\n\n💸 העברות\nYuval מעביר לאבי: 300₪')
    expect(text.split('\n').filter(Boolean).every((l) => l.startsWith('\u200f'))).toBe(true)
    expect(eveningText({ ...base, updated: false })).not.toContain('מעודכן')
    expect(eveningText({ ...base, updated: false, tournaments: [] })).not.toContain('🏆')
  })
})
