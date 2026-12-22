import type { Currency, Expense, Game, GameResult, Settlement } from '@/lib/domain/types'
import { placeRows, prizeLines } from '@/lib/tournament/results'
import type { TournamentState } from '@/lib/tournament/types'
import { calcSettlements, type SettlementTransfer } from './settlement'
import {
  currencySymbol,
  rtlMessage,
  rtlName,
  SHARE_FOOTER,
  transferLines,
} from './summary'

/** One closed game of an evening, with everything saved about it. */
export type EveningGame = {
  game: Game
  results: GameResult[]
  settlements: Settlement[]
}

export type EveningRow = {
  playerId: string
  /** Null for a kind of game this player sat out. */
  tournament: number | null
  cash: number | null
  expenses: number
  net: number
}

/** Oldest closed first; the last one is where the evening's transfers are kept. */
export function byClosing<T extends { game: Pick<Game, 'id' | 'closed_at'> }>(games: T[]): T[] {
  return [...games].sort(
    (a, b) =>
      Date.parse(a.game.closed_at ?? '') - Date.parse(b.game.closed_at ?? '') ||
      a.game.id.localeCompare(b.game.id),
  )
}

/** What each player won or lost across all the games, best evening first. */
export function eveningRows(games: Pick<EveningGame, 'game' | 'results'>[]): EveningRow[] {
  const rows = new Map<string, EveningRow>()
  for (const { game, results } of games) {
    const kind = game.kind === 'tournament' ? 'tournament' : 'cash'
    for (const r of results) {
      const row = rows.get(r.player_id) ?? {
        playerId: r.player_id,
        tournament: null,
        cash: null,
        expenses: 0,
        net: 0,
      }
      row[kind] = (row[kind] ?? 0) + r.game_net
      row.expenses += r.final_balance - r.game_net
      row.net += r.final_balance
      rows.set(r.player_id, row)
    }
  }
  return [...rows.values()].sort((a, b) => b.net - a.net || a.playerId.localeCompare(b.playerId))
}

export const eveningTransfers = (rows: EveningRow[]): SettlementTransfer[] =>
  calcSettlements(rows.map((r) => ({ playerId: r.playerId, amount: r.net })))

/** Whether these transfers leave everyone at zero. */
export function squares(nets: { playerId: string; net: number }[], transfers: SettlementTransfer[]): boolean {
  const left = new Map(nets.map((n) => [n.playerId, n.net]))
  for (const t of transfers) {
    left.set(t.from, (left.get(t.from) ?? 0) + t.amount)
    left.set(t.to, (left.get(t.to) ?? 0) - t.amount)
  }
  return [...left.values()].every((n) => n === 0)
}

const transfersOf = (games: EveningGame[]): SettlementTransfer[] =>
  games.flatMap((g) =>
    g.settlements.map((s) => ({ from: s.from_player_id, to: s.to_player_id, amount: s.amount })),
  )

/** One list of transfers, on one game, covers all of the evening's games. */
export function isMerged(games: EveningGame[]): boolean {
  if (games.length < 2) return false
  if (games.filter((g) => g.settlements.length > 0).length > 1) return false
  return squares(eveningRows(games), transfersOf(games))
}

/** Some game's money is in no list of transfers. */
export const isUnsettled = (games: EveningGame[]): boolean =>
  !squares(eveningRows(games), transfersOf(games))

const RECENT_DAYS = 3
/**
 * Whether closing a game joins it with the others of its date. Two tables from
 * last month were settled each on its own, and correcting one leaves the other
 * alone, unless something there is still owed.
 */
export function shouldMerge(games: EveningGame[], date: string, now: number): boolean {
  if (games.length < 2) return false
  return now - Date.parse(`${date}T00:00:00Z`) < RECENT_DAYS * 86_400_000 || isUnsettled(games)
}

const LRM = '\u200E'
const signed = (n: number, symbol: string) => `${LRM}${n > 0 ? '+' : n < 0 ? '-' : ''}${Math.abs(n)}${symbol}`

export function eveningText({
  groupName,
  date,
  currency,
  updated,
  tournaments,
  rows,
  transfers,
  names,
}: {
  groupName: string
  /** Already in words: "חמישי 24/12". */
  date: string
  currency: Currency
  /** An earlier game's summary may already be in the chat. */
  updated: boolean
  tournaments: Pick<TournamentState, 'name' | 'players' | 'prizes' | 'buy_in'>[]
  rows: EveningRow[]
  transfers: SettlementTransfer[]
  names: Map<string, string>
}): string {
  const symbol = currencySymbol(currency)
  const cash = rows.filter((r) => r.cash != null).sort((a, b) => b.cash! - a.cash!)
  return rtlMessage([
    updated ? 'סיכום ערב מעודכן – Royal Cash' : 'סיכום ערב – Royal Cash',
    `${rtlName(groupName)} · ${date}`,
    ...tournaments.flatMap((s) => [
      '',
      // Named only when there is more than one to tell apart.
      tournaments.length > 1 ? `🏆 ${rtlName(s.name)}` : '🏆 טורניר',
      ...prizeLines(placeRows(s), names, symbol),
    ]),
    ...(cash.length
      ? ['', '♠️ קאש', ...cash.map((r) => `${rtlName(names.get(r.playerId) ?? '')} ${signed(r.cash!, symbol)}`)]
      : []),
    '',
    '💸 העברות',
    ...transferLines(transfers, names, symbol),
    ...SHARE_FOOTER,
  ])
}

export const expensesTotal = (expenses: Pick<Expense, 'amount'>[]) =>
  expenses.reduce((s, e) => s + e.amount, 0)
