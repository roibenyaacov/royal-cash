import type { SupabaseClient } from '@supabase/supabase-js'
import type { Group } from '@/lib/domain/types'

export async function getGroups(supabase: SupabaseClient): Promise<Group[]> {
  const { data, error } = await supabase
    .from('groups')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) throw error
  return data ?? []
}

export async function getGroup(
  supabase: SupabaseClient,
  groupId: string,
): Promise<Group | null> {
  const { data, error } = await supabase
    .from('groups')
    .select('*')
    .eq('id', groupId)
    .single()

  if (error) return null
  return data
}

export async function archiveGroup(
  supabase: SupabaseClient,
  groupId: string,
): Promise<void> {
  // A plain UPDATE can't work: the SELECT policy hides archived groups, and
  // Postgres refuses an update whose new row the caller couldn't see.
  const { data, error } = await supabase.rpc('archive_group', {
    p_group_id: groupId,
  })

  if (error) throw error
  const result = data as { success?: boolean; error?: string } | null
  if (!result?.success) throw new Error(result?.error ?? 'archive_failed')
}

export type GroupSettings = {
  defaultBuyIn: number
  membersCanRemovePlayers: boolean
}

function isMissingRpc(
  error: { code?: string; message?: string } | null,
  fn: string,
): boolean {
  return (
    !!error &&
    (error.code === 'PGRST202' || !!error.message?.includes(fn))
  )
}

export type UpdateGroupSettingsError =
  | 'not_authenticated'
  | 'group_not_found'
  | 'not_group_member'
  | 'owner_only'
  | 'invalid_buy_in'
  | 'invalid_name'
  | 'unknown'

export async function updateGroupSettings(
  supabase: SupabaseClient,
  groupId: string,
  patch: {
    name?: string
    defaultBuyIn?: number
    membersCanRemovePlayers?: boolean
  },
): Promise<{ success: true } | { success: false; error: UpdateGroupSettingsError }> {
  const { data, error } = await supabase.rpc('update_group_settings', {
    p_group_id: groupId,
    p_name: patch.name ?? null,
    p_default_buy_in: patch.defaultBuyIn ?? null,
    p_members_can_remove_players: patch.membersCanRemovePlayers ?? null,
  })
  if (error) return { success: false, error: 'unknown' }
  const result = data as { success?: boolean; error?: UpdateGroupSettingsError } | null
  if (result?.success) return { success: true }
  return { success: false, error: result?.error ?? 'unknown' }
}

/** Owner only. Fails until migration 040 is applied. */
export async function setGroupShowTable(
  supabase: SupabaseClient,
  groupId: string,
  show: boolean,
): Promise<{ success: true } | { success: false; error: UpdateGroupSettingsError }> {
  const { data, error } = await supabase.rpc('set_group_show_table', {
    p_group_id: groupId,
    p_show: show,
  })
  if (error) return { success: false, error: 'unknown' }
  const result = data as { success?: boolean; error?: UpdateGroupSettingsError } | null
  if (result?.success) return { success: true }
  return { success: false, error: result?.error ?? 'unknown' }
}

export async function createGroup(
  supabase: SupabaseClient,
  name: string,
  ownerId: string,
  settings?: GroupSettings,
): Promise<Group> {
  // Migration 035: create the group together with its settings.
  if (settings) {
    const withSettings = await supabase.rpc('create_group_with_owner', {
      p_name: name,
      p_default_buy_in: settings.defaultBuyIn,
      p_members_can_remove_players: settings.membersCanRemovePlayers,
    })
    const result = withSettings.data as
      | { success?: boolean; group_id?: string; error?: string }
      | null
    if (!withSettings.error && result?.success && result.group_id) {
      const { data: row, error: selectError } = await supabase
        .from('groups')
        .select('*')
        .eq('id', result.group_id)
        .single()
      if (selectError) throw selectError
      return row
    }
    if (!withSettings.error && result?.error) {
      if (result.error === 'not_authenticated') throw new Error('Not authenticated')
      if (result.error === 'empty_name') throw new Error('Group name required')
      throw new Error(result.error)
    }
    if (
      withSettings.error &&
      !isMissingRpc(withSettings.error, 'create_group_with_owner')
    ) {
      throw new Error(withSettings.error.message)
    }
    // Not deployed yet — fall through to the settings-less path.
  }

  // Prefer the atomic RPC (migration 020) so group + owner-membership are
  // inserted in a single transaction. Falls back to the legacy two-step
  // path if the RPC isn't deployed yet — in that case orphan groups remain
  // possible until the migration is applied.
  const rpc = await supabase.rpc('create_group_with_owner', { p_name: name })
  const rpcError = rpc.error
  const rpcData = rpc.data as
    | { success?: boolean; group_id?: string; error?: string }
    | null

  const rpcMissing =
    !!rpcError &&
    (rpcError.code === 'PGRST202' ||
      rpcError.message?.includes('create_group_with_owner'))

  if (!rpcError && rpcData?.success && rpcData.group_id) {
    const { data: row, error: selectError } = await supabase
      .from('groups')
      .select('*')
      .eq('id', rpcData.group_id)
      .single()
    if (selectError) throw selectError
    return row
  }

  if (rpcError && !rpcMissing) {
    if (rpcData?.error === 'not_authenticated') {
      throw new Error('Not authenticated')
    }
    if (rpcData?.error === 'empty_name') {
      throw new Error('Group name required')
    }
    throw new Error(rpcError.message)
  }

  // Legacy fallback — pre-migration-020 deployments only.
  const groupId = crypto.randomUUID()

  const { error: insertError } = await supabase
    .from('groups')
    .insert({ id: groupId, name, owner_id: ownerId })

  if (insertError) throw insertError

  const { error: memberError } = await supabase
    .from('group_members')
    .insert({ group_id: groupId, user_id: ownerId, role: 'owner' })

  if (memberError) throw memberError

  const { data, error: selectError } = await supabase
    .from('groups')
    .select('*')
    .eq('id', groupId)
    .single()

  if (selectError) throw selectError
  return data
}
