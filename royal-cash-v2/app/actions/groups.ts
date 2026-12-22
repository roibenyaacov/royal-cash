'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { resolveUserDisplayName } from '@/lib/auth/display-name'
import {
  createGroup as dbCreateGroup,
  archiveGroup as dbArchiveGroup,
  updateGroupSettings as dbUpdateGroupSettings,
  setGroupShowTable,
  type UpdateGroupSettingsError,
} from '@/lib/db/groups'
import { createPlayer } from '@/lib/db/players'
import type { Group } from '@/lib/domain/types'

const MAX_GROUP_NAME_LENGTH = 80

export async function createGroupAction(
  name: string,
  settings?: { defaultBuyIn: number; membersCanRemovePlayers: boolean; showGroupTable?: boolean },
): Promise<Group> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  const trimmed = name.trim()
  if (!trimmed) throw new Error('Group name required')
  if (trimmed.length > MAX_GROUP_NAME_LENGTH) {
    throw new Error('Group name too long')
  }

  if (
    settings &&
    (!Number.isInteger(settings.defaultBuyIn) || settings.defaultBuyIn <= 0)
  ) {
    throw new Error('Invalid default buy-in')
  }

  const group = await dbCreateGroup(
    supabase,
    trimmed,
    user.id,
    settings && {
      defaultBuyIn: settings.defaultBuyIn,
      membersCanRemovePlayers: settings.membersCanRemovePlayers,
    },
  )
  if (settings?.showGroupTable === false) {
    // On unless turned off here. A separate call: the group is made either way,
    // and the table can be turned off later in the settings if this one fails.
    const hidden = await setGroupShowTable(supabase, group.id, false)
    if (hidden.success) group.show_group_table = false
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, email')
    .eq('id', user.id)
    .maybeSingle()

  const displayName = resolveUserDisplayName(profile, user)

  const { data: existingPlayer } = await supabase
    .from('players')
    .select('id')
    .eq('group_id', group.id)
    .eq('linked_user_id', user.id)
    .maybeSingle()

  if (!existingPlayer) {
    await createPlayer(supabase, group.id, displayName, undefined, user.id)
  }

  revalidatePath('/groups')
  revalidatePath(`/groups/${group.id}`)
  return group
}

export async function archiveGroupAction(groupId: string): Promise<void> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  const { data: group } = await supabase
    .from('groups')
    .select('owner_id')
    .eq('id', groupId)
    .maybeSingle()

  if (!group || group.owner_id !== user.id) {
    throw new Error('Not authorized')
  }

  await dbArchiveGroup(supabase, groupId)
  revalidatePath('/groups')
}

export async function updateGroupSettingsAction(
  groupId: string,
  patch: {
    name?: string
    defaultBuyIn?: number
    membersCanRemovePlayers?: boolean
    showGroupTable?: boolean
  },
): Promise<{ success: true } | { success: false; error: UpdateGroupSettingsError }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'not_authenticated' }

  if (
    patch.defaultBuyIn !== undefined &&
    (!Number.isInteger(patch.defaultBuyIn) || patch.defaultBuyIn <= 0)
  ) {
    return { success: false, error: 'invalid_buy_in' }
  }
  if (patch.name !== undefined) {
    const trimmed = patch.name.trim()
    if (!trimmed || trimmed.length > MAX_GROUP_NAME_LENGTH) {
      return { success: false, error: 'invalid_name' }
    }
    patch = { ...patch, name: trimmed }
  }

  const { showGroupTable, ...rest } = patch
  if (showGroupTable !== undefined) {
    const shown = await setGroupShowTable(supabase, groupId, showGroupTable)
    if (!shown.success) return shown
  }
  const result = Object.keys(rest).length
    ? await dbUpdateGroupSettings(supabase, groupId, rest)
    : ({ success: true } as const)
  if (result.success) {
    revalidatePath('/groups')
    revalidatePath(`/groups/${groupId}`)
  }
  return result
}
