import type { BuyIn, CashOut, Expense, ExpenseParticipant, GameResult } from '@/lib/domain/types'
import { calcAllPlayerBalances } from '@/lib/calculations/balance'
import { calcSettlements, type SettlementTransfer } from '@/lib/calculations/settlement'
import {
  currencySymbol,
  markedName,
  shareAmount,
  shareFooter,
  shareMessage,
  transferLines,
} from '@/lib/calculations/summary'
import { validateGameForClose, type ValidationError } from '@/lib/calculations/validation'
import type { Locale } from '@/lib/i18n/types'
import { actualStarts } from './clock'
import { byDeal } from './deal'
import type { TournamentEvent, TournamentState } from './types'

const MINUTE = 60_000

export type PlaceRow = {
  playerId: string
  /** Null for those who split the money without a winner between them. */
  place: number | null
  entries: number
  paid: number
  prize: number
  /** Prize less entries: before expenses. */
  net: number
}

/** Everyone by place, with what they paid and won. The prizes are the server's. */
export function placeRows(
  state: Pick<TournamentState, 'players' | 'prizes' | 'buy_in' | 'deal'>,
): PlaceRow[] {
  const split = state.deal ? byDeal(state.deal) : []
  const agreed = new Map(state.deal?.prizes.map((p) => [p.player_id, p.amount]))
  return state.players
    .map((p) => {
      const dealt = agreed.get(p.player_id)
      const place = dealt == null ? (p.place ?? 1) : p.player_id === state.deal?.winner_id ? 1 : null
      const paid = p.entries * state.buy_in
      const prize = dealt ?? state.prizes[place! - 1] ?? 0
      const row = { playerId: p.player_id, place, entries: p.entries, paid, prize, net: prize - paid }
      return { row, order: dealt == null ? split.length + place! : split.indexOf(p.player_id) }
    })
    .sort((a, b) => a.order - b.order)
    .map((x) => x.row)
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
  state: Pick<TournamentState, 'game_id' | 'players' | 'prizes' | 'buy_in' | 'deal'>,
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
export function prizeLines(
  rows: PlaceRow[],
  names: Map<string, string>,
  symbol: string,
  locale: Locale = 'he',
): string[] {
  return rows
    .filter((r) => r.prize > 0)
    .map((r) => `${r.place == null ? '•' : `${r.place}.`} ${markedName(names.get(r.playerId) ?? '', locale)} – ${shareAmount(r.prize, symbol, locale)}`)
}

/** Said beside the title when the last ones split the money. */
export const dealNote = (state: Pick<TournamentState, 'deal'>, locale: Locale = 'he') =>
  state.deal ? (locale === 'en' ? ' · Split' : ' · חלוקה') : ''

export function tournamentText(
  state: Pick<TournamentState, 'name' | 'currency' | 'players' | 'prizes' | 'buy_in' | 'deal'>,
  transfers: SettlementTransfer[],
  names: Map<string, string>,
  locale: Locale = 'he',
): string {
  const en = locale === 'en'
  const symbol = currencySymbol(state.currency)
  return shareMessage([
    en ? 'Tournament summary – Royal Cash' : 'סיכום טורניר – Royal Cash',
    markedName(state.name, locale),
    '',
    `🏆 ${en ? 'Tournament' : 'טורניר'}${dealNote(state, locale)}`,
    ...prizeLines(placeRows(state), names, symbol, locale),
    '',
    en ? '💸 Transfers' : '💸 העברות',
    ...transferLines(transfers, names, symbol, locale),
    ...shareFooter(locale),
  ], locale)
}
