import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { getGroupPlayers, getPlayersByIds } from '@/lib/db/players'
import { getTournamentState } from '@/lib/db/tournaments'
import { toTourPlayer } from '@/components/tournament/tour-player'

/** Everything the tournament screen needs for its first paint. */
export async function loadTournament(supabase: SupabaseClient, groupId: string, gameId: string) {
  const [state, group] = await Promise.all([
    getTournamentState(supabase, gameId),
    getGroupPlayers(supabase, groupId),
  ])
  // A one-night player can be seated without being on the group's list.
  const listed = new Set(group.map((p) => p.id))
  const guests = state.players.map((p) => p.player_id).filter((id) => !listed.has(id))
  const extra = guests.length ? await getPlayersByIds(supabase, guests) : []
  const roster = group.map(toTourPlayer)
  return { state, roster, players: [...roster, ...extra.map(toTourPlayer)] }
}
