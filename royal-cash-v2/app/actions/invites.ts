'use server'

import { createClient } from '@/lib/supabase/server'
import { resolveUserDisplayName } from '@/lib/auth/display-name'
import { generateToken } from '@/lib/utils/tokens'
import {
  createPlayerClaimInvite,
  createGroupInvite,
  createGameAccessLink,
  revokePendingPlayerClaimInvites,
} from '@/lib/db/invites'
import { createPlayer } from '@/lib/db/players'
import type { GameAccessLevel } from '@/lib/domain/types'

/** A player in the group nobody has claimed yet: maybe the person joining. */
export type UnclaimedPlayer = {
  id: string
  display_name: string
  avatar_url: string | null
}

type JoinGroupResult =
  | {
      success: true
      groupId: string
      alreadyMember: boolean
      /**
       * Players the group already had before this person joined, with no
       * account behind them. Somebody joining a group they have played with
       * for months is usually one of them; picking it (link_player_to_self)
       * moves their history to them and drops the empty player created here.
       */
      unclaimedPlayers: UnclaimedPlayer[]
    }
  | { success: false; error: 'token_expired' | 'max_uses_reached' | 'unknown' }

export async function joinGroupAction(token: string): Promise<JoinGroupResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  const { data, error: rpcError } = await supabase.rpc('accept_group_invite', {
    invite_token: token,
  })

  if (rpcError || !data?.success) {
    const err = data?.error ?? 'unknown'
    return {
      success: false,
      error: err === 'token_expired' || err === 'max_uses_reached' ? err : 'unknown',
    }
  }

  const groupId: string = data.group_id

  if (data.already_member) {
    return { success: true, groupId, alreadyMember: true, unclaimedPlayers: [] }
  }

  // Check if this user already has a linked player in the group
  const { data: existingPlayer } = await supabase
    .from('players')
    .select('id')
    .eq('group_id', groupId)
    .eq('linked_user_id', user.id)
    .maybeSingle()

  if (!existingPlayer) {
    // Resolve best display name from profile or auth metadata
    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name, email')
      .eq('id', user.id)
      .maybeSingle()

    const displayName = resolveUserDisplayName(profile, user)

    // accept_group_invite just added this user to group_members, so RLS
    // (migration 017 players_insert: is_group_member) allows the user
    // client to create the linked player row.
    await createPlayer(supabase, groupId, displayName, undefined, user.id)
  }

  const { data: unclaimed } = await supabase
    .from('players')
    .select('id, display_name, avatar_url')
    .eq('group_id', groupId)
    .eq('is_active', true)
    .is('linked_user_id', null)
    .order('display_name')

  return {
    success: true,
    groupId,
    alreadyMember: false,
    unclaimedPlayers: (unclaimed ?? []) as UnclaimedPlayer[],
  }
}

export async function generatePlayerClaimLink(
  playerId: string,
  expiresInHours: number = 48,
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  const token = generateToken()
  const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000)

  await revokePendingPlayerClaimInvites(supabase, playerId)
  await createPlayerClaimInvite(supabase, playerId, token, user.id, expiresAt)

  return { token }
}

export async function generateGroupInviteLink(
  groupId: string,
  options?: {
    role?: 'manager' | 'member'
    expiresInHours?: number
    maxUses?: number
  },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  const token = generateToken()
  const expiresAt = options?.expiresInHours
    ? new Date(Date.now() + options.expiresInHours * 60 * 60 * 1000)
    : undefined

  await createGroupInvite(supabase, groupId, token, user.id, {
    role: options?.role,
    expiresAt,
    maxUses: options?.maxUses,
  })

  return { token }
}

export async function generateGameAccessLink(
  gameId: string,
  options?: {
    expiresInHours?: number
    accessLevel?: GameAccessLevel
  },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  const token = generateToken()
  const expiresAt = options?.expiresInHours
    ? new Date(Date.now() + options.expiresInHours * 60 * 60 * 1000)
    : undefined

  await createGameAccessLink(supabase, gameId, token, user.id, {
    expiresAt,
    accessLevel: options?.accessLevel,
  })

  return { token }
}
