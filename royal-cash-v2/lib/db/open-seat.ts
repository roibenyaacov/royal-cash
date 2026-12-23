import type { SupabaseClient } from '@supabase/supabase-js'
import type { Game } from '@/lib/domain/types'
import { LONGEST_NIGHT } from '@/lib/calculations/night'
import { getMyLiveGames } from '@/lib/db/tournaments'

type Out = { game_id: string; player_id: string }

/**
 * The first game the user is still playing in: seated, not cashed out and not
 * busted. `out` lists everyone who has left one of those games.
 */
export function openSeat<G extends { id: string }>(games: G[], seated: Out[], out: Out[]): G | null {
  const gone = new Set(out.map((o) => `${o.game_id} ${o.player_id}`))
  return (
    games.find((g) =>
      seated.some((s) => s.game_id === g.id && !gone.has(`${s.game_id} ${s.player_id}`)),
    ) ?? null
  )
}

/** Drops tables nobody closed: a night does not run longer than LONGEST_NIGHT. */
export function stillPlaying<G extends { id: string; created_at: string }>(
  games: G[],
  /** When each tournament's clock started, which can be days after it was set up. */
  startedAt: Map<string, string | null>,
  now: number,
): G[] {
  return games.filter(
    (g) => now - Date.parse(startedAt.get(g.id) ?? g.created_at) < LONGEST_NIGHT,
  )
}

/**
 * The live game the signed-in user is sitting in right now, if any. Being a
 * member of the group is not enough: only a seat linked to the account counts.
 */
export async function getMyOpenSeat(supabase: SupabaseClient): Promise<Game | null> {
  const [live, session] = await Promise.all([
    getMyLiveGames(supabase),
    supabase.auth.getSession(),
  ])
  const userId = session.data.session?.user.id
  if (!userId || live.length === 0) return null

  const tournaments = live.filter((g) => g.kind === 'tournament').map((g) => g.id)
  const startedAt = new Map<string, string | null>()
  if (tournaments.length > 0) {
    const { data, error } = await supabase
      .from('tournaments')
      .select('game_id, started_at')
      .in('game_id', tournaments)
    if (error) throw error
    for (const r of data ?? []) startedAt.set(r.game_id as string, r.started_at as string | null)
  }
  const games = stillPlaying(live, startedAt, Date.now())
  if (games.length === 0) return null

  const mine = await supabase.from('players').select('id').eq('linked_user_id', userId)
  if (mine.error) throw mine.error
  const players = (mine.data ?? []).map((p) => p.id as string)
  if (players.length === 0) return null

  const rows = async (table: 'game_players' | 'cash_outs' | 'tournament_busts', ids: string[]) => {
    if (ids.length === 0) return []
    const { data, error } = await supabase
      .from(table)
      .select('game_id, player_id')
      .in('game_id', ids)
      .in('player_id', players)
    if (error) throw error
    return (data ?? []) as Out[]
  }
  const ids = games.map((g) => g.id)
  const [seated, cashedOut, busted] = await Promise.all([
    rows('game_players', ids),
    rows('cash_outs', ids),
    rows('tournament_busts', tournaments),
  ])
  return openSeat(games, seated, [...cashedOut, ...busted])
}
