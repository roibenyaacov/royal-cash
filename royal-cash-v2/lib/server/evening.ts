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

/** After a game left a joined evening: the games that stay get their transfers back. */
export const settleAfterReopen = (supabase: SupabaseClient, of: Evening): Promise<void> =>
  settleIf(supabase, of, isUnsettled)

export { isMerged }
