import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getGame } from '@/lib/db/games'
import { getPlayersByIds } from '@/lib/db/players'
import { getGameResults, getGameSettlements } from '@/lib/db/results'
import { getGameExpensesWithParticipants } from '@/lib/db/expenses'
import { getTournamentEvents } from '@/lib/db/tournaments'
import { awaitsOthers } from '@/lib/calculations/night'
import { getNight } from '@/lib/db/night'
import { isMerged } from '@/lib/calculations/evening'
import { loadEvening } from '@/lib/server/evening'
import { loadTournament } from '@/lib/server/tournament-page'
import { SavedTournament } from '@/components/tournament/saved-tournament'
import ResultsClient from './results-client'

export default async function ResultsPage({
  params,
  searchParams,
}: {
  params: Promise<{ groupId: string; gameId: string }>
  /** `own`: this game's own results, though its evening has a summary. */
  searchParams: Promise<{ own?: string }>
}) {
  const [{ groupId, gameId }, { own }] = await Promise.all([params, searchParams])
  const supabase = await createClient()

  const [game, results, settlements] = await Promise.all([
    getGame(supabase, gameId),
    getGameResults(supabase, gameId),
    getGameSettlements(supabase, gameId),
  ])

  if (!game) notFound()

  // A tournament that is still open ends on its own screen.
  if (game.kind === 'tournament' && game.status === 'active') {
    redirect(`/groups/${groupId}/games/${gameId}`)
  }

  // With another game of the same evening closed, who pays whom is worked out
  // for both together. A game not saved yet goes straight to that summary.
  // Resolve names for every player referenced here — including one-night
  // temporary players (is_active = false), which getGroupPlayers would drop,
  // leaving raw UUIDs in the results/settlements list.
  const referencedIds = Array.from(
    new Set([
      ...results.map((r) => r.player_id),
      ...settlements.flatMap((s) => [s.from_player_id, s.to_player_id]),
    ]),
  )
  const closed = game.status === 'closed'
  // Read together; one after another they were most of the wait here.
  const [evening, night, allPlayers] = await Promise.all([
    closed ? loadEvening(supabase, game).catch(() => []) : [],
    closed && !game.finalized_at ? getNight(supabase, game).catch(() => []) : [],
    game.kind === 'tournament' ? [] : getPlayersByIds(supabase, referencedIds),
  ])
  const inEvening = closed && isMerged(evening)
  if (inEvening && !game.finalized_at && !own) {
    redirect(`/groups/${groupId}/games/${gameId}/evening`)
  }

  // The others are not closed yet: who pays whom waits for the whole evening.
  const waiting = closed && !game.finalized_at && awaitsOthers(night, gameId)

  if (game.kind === 'tournament') {
    const [{ state, players }, events, { expenses }] = await Promise.all([
      loadTournament(supabase, game.group_id, gameId),
      getTournamentEvents(supabase, gameId),
      getGameExpensesWithParticipants(supabase, gameId),
    ])
    return (
      <SavedTournament
        state={state}
        events={events}
        players={players}
        expenses={expenses}
        transfers={settlements.map((s) => ({ from: s.from_player_id, to: s.to_player_id, amount: s.amount }))}
        finalized={!!game.finalized_at}
        inEvening={inEvening}
        waiting={waiting}
      />
    )
  }

  // Only send back to the close form when the game is still open *and* has
  // no saved results. After a successful close, RSC cache can briefly still
  // report status=active even though results were written — in that case we
  // must render the results screen, not bounce the user back to the table.
  if (game.status === 'active' && results.length === 0) {
    redirect(`/groups/${groupId}/games/${gameId}/close`)
  }

  return (
    <ResultsClient
      groupId={groupId}
      gameId={gameId}
      game={game}
      players={allPlayers}
      results={results}
      settlements={settlements}
      inEvening={inEvening}
        waiting={waiting}
    />
  )
}
