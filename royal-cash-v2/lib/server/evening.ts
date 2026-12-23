import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import {
  byClosing,
  eveningRows,
  eveningTransfers,
  isMerged,
  isUnsettled,
  shouldMerge,
  type EveningGame,
} from '@/lib/calculations/evening'
import { nightDate } from '@/lib/calculations/night'
import { getGameResults, getGameSettlements } from '@/lib/db/results'
import type { Game } from '@/lib/domain/types'

type Evening = Pick<Game, 'group_id' | 'date' | 'currency'>

/** The closed games of this game's group and date, with what was saved about them. */
export async function loadEvening(supabase: SupabaseClient, of: Evening): Promise<EveningGame[]> {
  const { data, error } = await supabase
    .from('games')
    .select('*')
    .eq('group_id', of.group_id)
    .eq('date', of.date)
    .eq('currency', of.currency)
    .eq('status', 'closed')
  if (error) throw error
  const games = (data ?? []) as Game[]
  // A game alone on its date is the usual case, and needs nothing more.
  if (games.length < 2) return games.map((game) => ({ game, results: [], settlements: [] }))
  return withDetails(supabase, games)
}

const withDetails = async (supabase: SupabaseClient, games: Game[]) =>
  byClosing(
    await Promise.all(
      games.map(async (game) => {
        const [results, settlements] = await Promise.all([
          getGameResults(supabase, game.id),
          getGameSettlements(supabase, game.id),
        ])
        return { game, results, settlements }
      }),
    ),
  )

async function settle(supabase: SupabaseClient, games: EveningGame[]): Promise<string | null> {
  const { data, error } = await supabase.rpc('settle_evening', {
    p_game_id: games[0].game.id,
    p_game_ids: games.map((g) => g.game.id),
    p_settlements: eveningTransfers(eveningRows(games)).map((t) => ({
      from_player_id: t.from,
      to_player_id: t.to,
      amount: t.amount,
    })),
  })
  // Migration 042 not applied yet: every game keeps its own transfers.
  if (error?.code === 'PGRST202') return null
  if (error) throw error
  return (data as { error?: string } | null)?.error ?? null
}

/** Reads the evening, and settles it when `needed` says so. Once more if it changed meanwhile. */
async function settleIf(
  supabase: SupabaseClient,
  of: Evening,
  needed: (games: EveningGame[]) => boolean,
): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    let games = await loadEvening(supabase, of)
    if (games.length === 1) games = await withDetails(supabase, [games[0].game])
    if (games.length === 0 || !needed(games)) return
    const code = await settle(supabase, games)
    if (!code) return
    if (code !== 'evening_changed') throw new Error(code)
  }
}

/**
 * After a game closed: one list of transfers for its whole evening. The game is
 * already saved with transfers of its own, so a failure here loses nothing.
 */
export async function settleAfterClose(supabase: SupabaseClient, of: Evening): Promise<void> {
  try {
    await settleIf(supabase, of, (games) => shouldMerge(games, of.date, Date.now()))
  } catch (err) {
    console.error('Failed to settle the evening:', err)
  }
}

/** Closing the evening: joins its games if that failed when the last one closed. */
export const settleBeforeSummary = (supabase: SupabaseClient, of: Evening): Promise<void> =>
  settleIf(supabase, of, (games) => !isMerged(games) && shouldMerge(games, of.date, Date.now()))

/** The date of a game that starts at `start`: last evening's, when it is still going on. */
export async function dateOfNight(
  supabase: SupabaseClient,
  game: Evening & { id?: string },
  start: number,
): Promise<string> {
  const yesterday = new Date(Date.parse(`${game.date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
  const { data, error } = await supabase
    .from('games')
    .select('id, kind, created_at, closed_at')
    .eq('group_id', game.group_id)
    .eq('date', yesterday)
    .eq('currency', game.currency)
  if (error) throw error
  const rows = (data ?? []).filter((g) => g.id !== game.id)
  const ids = rows.filter((g) => g.kind === 'tournament').map((g) => g.id as string)
  const started = new Map<string, string | null>()
  if (ids.length > 0) {
    const tours = await supabase.from('tournaments').select('game_id, started_at').in('game_id', ids)
    if (tours.error) throw tours.error
    for (const row of tours.data ?? []) started.set(row.game_id, row.started_at)
  }
  return nightDate(
    { date: game.date, start },
    rows.flatMap((g) => {
      const at = g.kind === 'tournament' ? started.get(g.id) : g.created_at
      return at
        ? [{ date: yesterday, start: Date.parse(at), closed: g.closed_at ? Date.parse(g.closed_at) : null }]
        : []
    }),
  )
}

/** After a game left a joined evening: the games that stay get their transfers back. */
export const settleAfterReopen = (supabase: SupabaseClient, of: Evening): Promise<void> =>
  settleIf(supabase, of, isUnsettled)

export { isMerged }
