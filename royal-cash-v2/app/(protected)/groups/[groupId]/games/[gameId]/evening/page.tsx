import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getGameCashOuts } from '@/lib/db/cashouts'
import { getGameExpensesWithParticipants } from '@/lib/db/expenses'
import { getGame } from '@/lib/db/games'
import { getGroup } from '@/lib/db/groups'
import { getPlayersByIds } from '@/lib/db/players'
import { getTournamentState } from '@/lib/db/tournaments'
import { getNight } from '@/lib/db/night'
import { eveningRows, isMerged } from '@/lib/calculations/evening'
import { loadEvening } from '@/lib/server/evening'
import { EveningSummary, type EveningPart } from '@/components/tournament/evening-summary'
import { toTourPlayer } from '@/components/tournament/tour-player'

export default async function EveningPage({
  params,
}: {
  params: Promise<{ groupId: string; gameId: string }>
}) {
  const { groupId, gameId } = await params
  const supabase = await createClient()
  const game = await getGame(supabase, gameId)
  if (!game) notFound()
  const games = await loadEvening(supabase, game)
  // On its own again, or settled game by game: its own results say it all.
  if (!isMerged(games)) redirect(`/groups/${groupId}/games/${gameId}/results`)

  const rows = eveningRows(games)
  const transfers = games.flatMap((g) =>
    g.settlements.map((s) => ({ from: s.from_player_id, to: s.to_player_id, amount: s.amount })),
  )
  const [group, players, parts, expenses, night] = await Promise.all([
    getGroup(supabase, game.group_id),
    getPlayersByIds(supabase, rows.map((r) => r.playerId)),
    Promise.all(
      games.map(async ({ game: g, results }): Promise<EveningPart> => {
        const base = { id: g.id, name: g.name, players: results.length, saved: !!g.finalized_at }
        const closed = Date.parse(g.closed_at ?? g.created_at)
        if (g.kind === 'tournament') {
          const state = await getTournamentState(supabase, g.id)
          return {
            ...base,
            start: state.started_at ? Date.parse(state.started_at) : closed,
            end: state.finished_at ? Date.parse(state.finished_at) : closed,
            tournament: {
              name: state.name,
              players: state.players,
              prizes: state.prizes,
              buy_in: state.buy_in,
              deal: state.deal,
            },
          }
        }
        // When the last player was first counted out: a table corrected the
        // next morning still ended last night.
        const outs = await getGameCashOuts(supabase, g.id)
        const end = outs.length ? Math.max(...outs.map((c) => Date.parse(c.created_at))) : closed
        return { ...base, start: Date.parse(g.created_at), end, tournament: null }
      }),
    ),
    Promise.all(games.map((g) => getGameExpensesWithParticipants(supabase, g.game.id))),
    getNight(supabase, game),
  ])

  return (
    <EveningSummary
      groupId={game.group_id}
      groupName={group?.name ?? ''}
      date={game.date}
      currency={game.currency}
      parts={parts}
      rows={rows}
      transfers={transfers}
      expenses={expenses.flatMap((e) => e.expenses)}
      players={players.map(toTourPlayer)}
      open={night.filter((g) => g.stage !== 'closed').map((g) => g.name)}
    />
  )
}
