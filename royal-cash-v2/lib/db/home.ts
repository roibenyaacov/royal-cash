import type { SupabaseClient } from '@supabase/supabase-js'
import type { Night } from '@/lib/display/home-board'
import { getTournamentOutcomes } from '@/lib/db/tournaments'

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

/** How many games the home's table and its row of recent nights go back. */
export const HOME_NIGHTS = 5

/**
 * The group's latest saved nights with every player's result, newest first:
 * the last few of any kind, and the last few cash ones on their own, so a run
 * of tournaments does not empty the group table.
 * Members may read only their own game_results rows, so each night comes
 * through get_game_results_for_member, the same call the results page uses.
 */
export async function getGroupNights(
  supabase: SupabaseClient,
  groupId: string,
): Promise<{ recent: Night[]; cash: Night[] }> {
  const latest = async (cashOnly: boolean) => {
    let query = supabase
      .from('games')
      .select('id, date, kind')
      .eq('group_id', groupId)
      .not('finalized_at', 'is', null)
    if (cashOnly) query = query.eq('kind', 'cash')
    const { data, error } = await query
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(HOME_NIGHTS)
    if (error) throw error
    return data ?? []
  }
  const [recent, cash] = await Promise.all([latest(false), latest(true)])
  const games = [...new Map([...recent, ...cash].map((g) => [g.id as string, g])).values()]

  const [outcomes, results] = await Promise.all([
    getTournamentOutcomes(
      supabase,
      games.filter((g) => g.kind === 'tournament').map((g) => g.id as string),
    ),
    Promise.all(
      games.map(async (g) => {
        const { data, error } = await supabase.rpc('get_game_results_for_member', { p_game_id: g.id })
        if (error) throw error
        return (data ?? []) as { player_id: string; game_net: number; total_buy_in: number }[]
      }),
    ),
  ])
  const nights = new Map<string, Night>()
  games.forEach((g, i) => {
    if (results[i].length === 0) return
    const outcome = outcomes.get(g.id)
    nights.set(g.id, {
      gameId: g.id,
      date: g.date,
      kind: g.kind === 'tournament' ? 'tournament' : 'cash',
      results: results[i].map((r) => ({ playerId: r.player_id, net: r.game_net, buyIn: r.total_buy_in })),
      ...(outcome && { winnerId: outcome.winnerId }),
    })
  })
  const pick = (list: { id: string }[]) => list.flatMap((g) => nights.get(g.id) ?? [])
  return { recent: pick(recent), cash: pick(cash) }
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
