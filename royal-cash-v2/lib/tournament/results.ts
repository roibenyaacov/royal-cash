import type { BuyIn, CashOut, Expense, ExpenseParticipant, GameResult } from '@/lib/domain/types'
import { calcAllPlayerBalances } from '@/lib/calculations/balance'
import { calcSettlements, type SettlementTransfer } from '@/lib/calculations/settlement'
import {
  currencySymbol,
  rtlMessage,
  rtlName,
  SHARE_FOOTER,
  transferLines,
} from '@/lib/calculations/summary'
import { validateGameForClose, type ValidationError } from '@/lib/calculations/validation'
import { actualStarts } from './clock'
import type { TournamentEvent, TournamentState } from './types'

const MINUTE = 60_000

export type PlaceRow = {
  playerId: string
  place: number
  entries: number
  paid: number
  prize: number
  /** Prize less entries: before expenses. */
  net: number
}

/** Everyone by place, with what they paid and won. The prizes are the server's. */
export function placeRows(
  state: Pick<TournamentState, 'players' | 'prizes' | 'buy_in'>,
): PlaceRow[] {
  return state.players
    .map((p) => {
      const place = p.place ?? 1
      const paid = p.entries * state.buy_in
      const prize = state.prizes[place - 1] ?? 0
      return { playerId: p.player_id, place, entries: p.entries, paid, prize, net: prize - paid }
    })
    .sort((a, b) => a.place - b.place)
}

export function byExpense(participants: ExpenseParticipant[]): Map<string, ExpenseParticipant[]> {
  const map = new Map<string, ExpenseParticipant[]>()
  for (const p of participants) map.set(p.expense_id, [...(map.get(p.expense_id) ?? []), p])
  return map
}

export type TournamentSettlement = {
  results: Omit<GameResult, 'id' | 'created_at'>[]
  transfers: SettlementTransfer[]
  errors: ValidationError[]
}

/**
 * What a finished tournament comes to, expenses included. The same sums as a
 * cash table: entries are what a player put in, the prize is what they left with.
 */
export function settleTournament(
  state: Pick<TournamentState, 'game_id' | 'players' | 'prizes' | 'buy_in'>,
  expenses: Expense[],
  participants: ExpenseParticipant[],
): TournamentSettlement {
  const rows = placeRows(state)
  const ids = rows.map((r) => r.playerId)
  const base = { id: '', game_id: state.game_id, created_by: null, created_at: '' }
  const buyIns: BuyIn[] = rows.map((r) => ({ ...base, player_id: r.playerId, amount: r.paid, note: null }))
  const cashOuts: CashOut[] = rows.map((r) => ({
    ...base,
    player_id: r.playerId,
    amount: r.prize,
    updated_at: '',
  }))
  const shares = byExpense(participants)
  const { errors } = validateGameForClose(ids, buyIns, cashOuts, expenses, shares)
  const results = calcAllPlayerBalances(ids, buyIns, cashOuts, expenses, shares, state.game_id)
  return {
    results,
    transfers: calcSettlements(results.map((r) => ({ playerId: r.player_id, amount: r.final_balance }))),
    errors,
  }
}

export type Stop = { kind: 'break' | 'pause'; from: number; to: number }

/** Breaks and pauses as they really were, between the start and the last hand. */
export function stops(
  state: Pick<TournamentState, 'levels' | 'started_at' | 'finished_at'>,
  events: TournamentEvent[],
): Stop[] {
  if (!state.started_at || !state.finished_at) return []
  const start = Date.parse(state.started_at)
  const end = Date.parse(state.finished_at)
  const out: Stop[] = []
  const add = (kind: Stop['kind'], from: number, to: number) => {
    const a = Math.max(from, start)
    const b = Math.min(to, end)
    if (b > a) out.push({ kind, from: a, to: b })
  }

  // What happened after the last hand is not part of the evening.
  const during = events.filter((e) => Date.parse(e.created_at) <= end)
  const began = actualStarts(state.levels, during, end)
  state.levels.forEach((l, i) => {
    const from = began[i]
    if (l.kind === 'break' && from != null) add('break', from, began[i + 1] ?? end)
  })

  let since: number | null = null
  for (const e of [...during].sort((a, b) => a.id - b.id)) {
    const at = Date.parse(e.created_at)
    if (e.type === 'start') since = null
    else if (e.type === 'pause') since = at
    else if (e.type === 'resume' && since != null) {
      add('pause', since, at)
      since = null
    }
  }
  if (since != null) add('pause', since, end)
  return out.sort((a, b) => a.from - b.from)
}

/** Whole minutes spent in these stops, pauses inside a break counted as pauses. */
export function stopMinutes(all: Stop[], kind: Stop['kind']): number {
  const length = (list: Stop[]) => list.reduce((s, x) => s + x.to - x.from, 0)
  const pauses = all.filter((s) => s.kind === 'pause')
  if (kind === 'pause') return Math.round(length(pauses) / MINUTE)
  const breaks = all.filter((s) => s.kind === 'break')
  const inside = breaks.flatMap((b) =>
    pauses
      .map((p) => ({ ...p, from: Math.max(p.from, b.from), to: Math.min(p.to, b.to) }))
      .filter((p) => p.to > p.from),
  )
  return Math.round((length(breaks) - length(inside)) / MINUTE)
}

/** Paid places, one per line, for the group chat. */
export function prizeLines(rows: PlaceRow[], names: Map<string, string>, symbol: string): string[] {
  return rows
    .filter((r) => r.prize > 0)
    .map((r) => `${r.place}. ${rtlName(names.get(r.playerId) ?? '')} – ${r.prize}${symbol}`)
}

export function tournamentText(
  state: Pick<TournamentState, 'name' | 'currency' | 'players' | 'prizes' | 'buy_in'>,
  transfers: SettlementTransfer[],
  names: Map<string, string>,
): string {
  const symbol = currencySymbol(state.currency)
  return rtlMessage([
    'סיכום טורניר – Royal Cash',
    rtlName(state.name),
    '',
    '🏆 טורניר',
    ...prizeLines(placeRows(state), names, symbol),
    '',
    '💸 העברות',
    ...transferLines(transfers, names, symbol),
    ...SHARE_FOOTER,
  ])
}
