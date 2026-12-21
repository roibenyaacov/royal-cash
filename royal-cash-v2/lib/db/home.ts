import type { SupabaseClient } from '@supabase/supabase-js'
import type { Night } from '@/lib/display/home-board'

/** What a row on the home screen says about a group besides its name. */
export type GroupSummary = {
  playerCount: number
  /** `games.date` of the most recent game, any status; null if none yet. */
  lastGameDate: string | null
}

/** The live numbers on the home screen's "playing now" card. */
export type LiveGameSnapshot = {
  playerCount: number
  /** Sum of every buy-in so far, in whole currency units. */
  pot: number
}

// One query per table for every group the user can see (RLS scopes both), so
// the cost does not grow with the number of groups.
export async function getGroupSummaries(
  supabase: SupabaseClient,
): Promise<Map<string, GroupSummary>> {
  const [players, games] = await Promise.all([
    supabase.from('players').select('group_id').eq('is_active', true),
    supabase
      .from('games')
      .select('group_id, date')
      .order('date', { ascending: false }),
  ])
  if (players.error) throw players.error
  if (games.error) throw games.error

  const summaries = new Map<string, GroupSummary>()
  const entry = (groupId: string) => {
    let s = summaries.get(groupId)
    if (!s) {
      s = { playerCount: 0, lastGameDate: null }
      summaries.set(groupId, s)
    }
    return s
  }
  for (const p of players.data ?? []) entry(p.group_id).playerCount++
  // Rows arrive newest first, so the first date seen per group is its latest.
  for (const g of games.data ?? []) {
    const s = entry(g.group_id)
    if (!s.lastGameDate) s.lastGameDate = g.date
  }
  return summaries
}

/**
 * The group's latest saved nights with every player's result, newest first.
 * Members may read only their own game_results rows, so each night comes
 * through get_game_results_for_member, the same call the results page uses.
 */
export async function getGroupNights(
  supabase: SupabaseClient,
  groupId: string,
  limit = 12,
): Promise<Night[]> {
  const { data: games, error } = await supabase
    .from('games')
    .select('id, date, kind')
    .eq('group_id', groupId)
    .not('finalized_at', 'is', null)
    .order('date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error

  const nights = await Promise.all(
    (games ?? []).map(async (g) => {
      const { data, error: rpcError } = await supabase.rpc('get_game_results_for_member', {
        p_game_id: g.id,
      })
      if (rpcError) throw rpcError
      return {
        gameId: g.id as string,
        date: g.date as string,
        kind: (g.kind === 'tournament' ? 'tournament' : 'cash') as Night['kind'],
        results: ((data ?? []) as { player_id: string; game_net: number; total_buy_in: number }[]).map(
          (r) => ({ playerId: r.player_id, net: r.game_net, buyIn: r.total_buy_in }),
        ),
      }
    }),
  )
  return nights.filter((n) => n.results.length > 0)
}

export async function getLiveGameSnapshot(
  supabase: SupabaseClient,
  gameId: string,
): Promise<LiveGameSnapshot> {
  const [players, buyIns] = await Promise.all([
    supabase
      .from('game_players')
      .select('id', { count: 'exact', head: true })
      .eq('game_id', gameId),
    supabase.from('buy_ins').select('amount').eq('game_id', gameId),
  ])
  if (players.error) throw players.error
  if (buyIns.error) throw buyIns.error
  return {
    playerCount: players.count ?? 0,
    pot: (buyIns.data ?? []).reduce((sum, b) => sum + (b.amount as number), 0),
  }
}
