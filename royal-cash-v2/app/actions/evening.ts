'use server'

import { getGame } from '@/lib/db/games'
import { assertGroupMember } from '@/lib/server/authorize-game'
import { settleBeforeSummary } from '@/lib/server/evening'
import { createClient } from '@/lib/supabase/server'

/** On the way to the evening's summary: makes sure its games share one list of transfers. */
export async function prepareEveningAction(gameId: string): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')
  const game = await getGame(supabase, gameId)
  if (!game) throw new Error('Game not found')
  await assertGroupMember(supabase, game.group_id, user.id)
  await settleBeforeSummary(supabase, game)
}
