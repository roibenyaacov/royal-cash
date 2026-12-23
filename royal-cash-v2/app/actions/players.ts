'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createPlayer as dbCreatePlayer, removePlayer as dbRemovePlayer, linkPlayerToSelf } from '@/lib/db/players'
import { assertGroupMember, assertGroupOwner } from '@/lib/server/authorize-game'
import type { Player } from '@/lib/domain/types'

export async function createPlayerAction(
  groupId: string,
  displayName: string,
  phone?: string,
): Promise<Player> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  await assertGroupMember(supabase, groupId, user.id)

  const player = await dbCreatePlayer(supabase, groupId, displayName, phone)
  revalidatePath(`/groups/${groupId}`)
  revalidatePath('/groups')
  return player
}

export async function linkPlayerToSelfAction(playerId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  const result = await linkPlayerToSelf(supabase, playerId)
  if (result.success) {
    revalidatePath(`/groups/${result.groupId}`)
    revalidatePath('/groups')
    revalidatePath('/profile')
  }
  return result
}

export async function removePlayerAction(
  groupId: string,
  playerId: string,
): Promise<void> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  // Migration 035: the owner, or any member when the group allows it.
  const { data, error } = await supabase.rpc('remove_group_player', {
    p_player_id: playerId,
  })

  const rpcMissing =
    !!error &&
    (error.code === 'PGRST202' || error.message?.includes('remove_group_player'))

  if (!error) {
    const result = data as { success?: boolean; group_id?: string; error?: string } | null
    if (!result?.success) throw new Error(result?.error ?? 'Not authorized')
    if (result.group_id !== groupId) throw new Error('Player not found')
  } else if (rpcMissing) {
    // Pre-035 deployments: owner only, as before.
    await assertGroupOwner(supabase, groupId, user.id)

    const { data: player } = await supabase
      .from('players')
      .select('group_id, is_active')
      .eq('id', playerId)
      .maybeSingle()

    if (!player || player.group_id !== groupId) {
      throw new Error('Player not found')
    }
    if (!player.is_active) return

    await dbRemovePlayer(supabase, playerId)
  } else {
    throw new Error(error.message)
  }

  revalidatePath(`/groups/${groupId}`)
  revalidatePath(`/groups/${groupId}/players/${playerId}`)
  revalidatePath('/groups')
}
