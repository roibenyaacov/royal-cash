import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getGame as dbGetGame } from '@/lib/db/games'
import type { Game } from '@/lib/domain/types'
import type { SupabaseClient } from '@supabase/supabase-js'

type ActiveGameMutationContext = {
  userId: string
  game: Game
  db: SupabaseClient
}

export async function assertGroupMember(
  supabase: SupabaseClient,
  groupId: string,
  userId: string,
): Promise<void> {
  const { data: membership } = await supabase
    .from('group_members')
    .select('id')
    .eq('group_id', groupId)
    .eq('user_id', userId)
    .maybeSingle()

  if (!membership) throw new Error('Not a group member')
}

export async function assertGroupOwner(
  supabase: SupabaseClient,
  groupId: string,
  userId: string,
): Promise<void> {
  const { data: group } = await supabase
    .from('groups')
    .select('owner_id')
    .eq('id', groupId)
    .maybeSingle()

  if (!group || group.owner_id !== userId) {
    throw new Error('Not authorized')
  }
}

/**
 * `playerIds`: players who must already sit at this table. Checked here because
 * the user, the game and the seats can be read at the same time, where one
 * after another they were most of the wait for every buy-in.
 */
export async function authorizeActiveGameMutation(
  gameId: string,
  playerIds: string[] = [],
): Promise<ActiveGameMutationContext> {
  const supabase = await createClient()
  const [
    {
      data: { user },
    },
    game,
    seated,
  ] = await Promise.all([
    supabase.auth.getUser(),
    dbGetGame(supabase, gameId),
    seatedAmong(supabase, gameId, playerIds),
  ])
  if (!user) throw new Error('Not authenticated')
  if (!game) throw new Error('Game not found')
  if (game.status !== 'active') throw new Error('Game is not active')

  const { data: membership } = await supabase
    .from('group_members')
    .select('id')
    .eq('group_id', game.group_id)
    .eq('user_id', user.id)
    .maybeSingle()

  if (!membership) throw new Error('Not a group member')
  if (playerIds.some((id) => !seated.has(id))) throw new Error('Player not in game')

  // Return the authenticated user's Supabase client so every mutation is
  // still gated by RLS (migration 017 grants insert/update/delete on
  // active-game tables to every group member). This preserves defense in
  // depth: a bug in this Node-side membership check cannot escalate beyond
  // what the user's auth.uid() is allowed to do in Postgres.
  return {
    userId: user.id,
    game,
    db: supabase,
  }
}

/** Which of these players sit at the table. */
export async function seatedAmong(
  db: SupabaseClient,
  gameId: string,
  playerIds: string[],
): Promise<Set<string>> {
  if (playerIds.length === 0) return new Set()
  const { data, error } = await db
    .from('game_players')
    .select('player_id')
    .eq('game_id', gameId)
    .in('player_id', [...new Set(playerIds)])

  if (error) throw error
  return new Set((data ?? []).map((row) => row.player_id as string))
}
