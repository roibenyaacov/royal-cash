import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getGroup } from '@/lib/db/groups'
import { getGroupPlayers } from '@/lib/db/players'
import { getGamePlayers, getGroupGames } from '@/lib/db/games'
import { TournamentSetup } from '@/components/tournament/tournament-setup'
import { toTourPlayer } from '@/components/tournament/tour-player'
import { FALLBACK_GROUP_BUY_IN } from '@/lib/domain/types'

export default async function NewTournamentPage({
  params,
}: {
  params: Promise<{ groupId: string }>
}) {
  const { groupId } = await params
  const supabase = await createClient()
  const [group, players, games] = await Promise.all([
    getGroup(supabase, groupId),
    getGroupPlayers(supabase, groupId),
    getGroupGames(supabase, groupId).catch(() => []),
  ])
  if (!group) notFound()

  // Whoever came last time is the best guess for tonight; a tap changes it.
  const last = games[0] ? await getGamePlayers(supabase, games[0].id).catch(() => []) : []
  const cameLast = new Set(last.map((p) => p.player_id))
  const regulars = players.filter((p) => cameLast.has(p.id))

  return (
    <TournamentSetup
      groupId={groupId}
      initialPlayers={players.map(toTourPlayer)}
      initialSelected={(regulars.length >= 2 ? regulars : players).map((p) => p.id)}
      defaultBuyIn={group.default_buy_in ?? FALLBACK_GROUP_BUY_IN}
      takenNames={games.map((g) => g.name)}
    />
  )
}
