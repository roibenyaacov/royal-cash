import type { SupabaseClient } from '@supabase/supabase-js'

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
