'use server'

import { revalidatePath } from 'next/cache'
import { getGameExpensesWithParticipants } from '@/lib/db/expenses'
import { getGame } from '@/lib/db/games'
import { getTournamentState } from '@/lib/db/tournaments'
import { assertGroupMember } from '@/lib/server/authorize-game'
import { settleAfterClose } from '@/lib/server/evening'
import { createClient } from '@/lib/supabase/server'
import { settleTournament } from '@/lib/tournament/results'

/**
 * Saves a finished tournament's results and transfers. Everything is worked out
 * here from the database, which also refuses results that do not match the
 * entries and the prizes. Safe to call again.
 */
export async function closeTournamentAction(gameId: string): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')
  const game = await getGame(supabase, gameId)
  if (!game || game.kind !== 'tournament') throw new Error('Game not found')
  await assertGroupMember(supabase, game.group_id, user.id)

  if (game.status === 'active') {
    const [state, { expenses, participants }] = await Promise.all([
      getTournamentState(supabase, gameId),
      getGameExpensesWithParticipants(supabase, gameId),
    ])
    if (state.state !== 'finished') throw new Error('tournament_not_finished')
    const { results, transfers, errors } = settleTournament(state, expenses, participants)
    if (errors.length > 0) throw new Error('validation_failed')

    const { data, error } = await supabase.rpc('close_game_atomic', {
      p_game_id: gameId,
      p_cash_outs: [],
      p_results: results,
      p_settlements: transfers.map((t) => ({
        from_player_id: t.from,
        to_player_id: t.to,
        amount: t.amount,
      })),
    })
    if (error) throw new Error(error.message)
    const payload = data as { success?: boolean; error?: string } | null
    if (!payload?.success) throw new Error(payload?.error ?? 'close_failed')
  }
  await settleAfterClose(supabase, game)

  revalidatePath(`/groups/${game.group_id}`)
  revalidatePath(`/groups/${game.group_id}/games/${gameId}`)
  revalidatePath(`/groups/${game.group_id}/games/${gameId}/results`)
}
