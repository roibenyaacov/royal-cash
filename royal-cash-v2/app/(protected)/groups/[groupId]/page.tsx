import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getGroup } from '@/lib/db/groups'
import { getGroupPlayers, getPlayersByIds } from '@/lib/db/players'
import { getGroupGames } from '@/lib/db/games'
import { getPlayerGroupStats, getGroupWinRecords } from '@/lib/db/stats'
import { getTournamentOutcomes, getTournamentStatuses, type TournamentOutcome, type TournamentStatus } from '@/lib/db/tournaments'
import { getGamesWithTransfers } from '@/lib/db/settlements'
import { joinedEvenings } from '@/lib/calculations/evening'
import GroupDetailClient from './group-detail-client'
import type { Player, PlayerGroupStats, GroupWinRecord } from '@/lib/domain/types'

export default async function GroupDetailPage({
  params,
}: {
  params: Promise<{ groupId: string }>
}) {
  const { groupId } = await params
  const supabase = await createClient()

  const [group, players, games, stats, winRecords, { data: { user } }] = await Promise.all([
    getGroup(supabase, groupId),
    getGroupPlayers(supabase, groupId),
    getGroupGames(supabase, groupId),
    getPlayerGroupStats(supabase, groupId).catch(() => [] as PlayerGroupStats[]),
    getGroupWinRecords(supabase, groupId).catch(() => [] as GroupWinRecord[]),
    supabase.auth.getUser(),
  ])

  if (!group) notFound()

  // The podium is for cash nights: a tournament prize is not a win at the table.
  const tournamentIds = new Set(games.filter((g) => g.kind === 'tournament').map((g) => g.id))
  const cashRecords = winRecords.filter((r) => !tournamentIds.has(r.game_id))

  const closed = games.filter((g) => g.status === 'closed')
  // Only a day with more than one game can be a joined evening.
  const crowded = closed.filter((g) => closed.some((o) => o.id !== g.id && o.date === g.date && o.currency === g.currency))
  const [statuses, outcomes, withTransfers] = await Promise.all([
    getTournamentStatuses(
      supabase,
      games.filter((g) => g.status === 'active'),
    ).catch(() => new Map<string, TournamentStatus>()),
    getTournamentOutcomes(
      supabase,
      closed.filter((g) => g.kind === 'tournament').map((g) => g.id),
    ).catch(() => new Map<string, TournamentOutcome>()),
    getGamesWithTransfers(
      supabase,
      crowded.map((g) => g.id),
    ).catch(() => new Set<string>()),
  ])

  // A record can belong to a one-night temporary player (is_active = false),
  // which getGroupPlayers drops — resolve those names separately so the podium
  // shows a name instead of falling back to a raw player id.
  const rosterIds = new Set(players.map((p) => p.id))
  const missingNameIds = Array.from(
    new Set(
      [
        ...cashRecords.map((r) => r.player_id),
        ...[...outcomes.values()].flatMap((o) => (o.split.length ? o.split : o.order.slice(0, 3))),
      ].filter((id) => !rosterIds.has(id)),
    ),
  )
  const winRecordPlayers = await getPlayersByIds(supabase, missingNameIds).catch(
    () => [] as Player[],
  )

  return (
    <GroupDetailClient
      renderId={randomUUID()}
      groupId={groupId}
      group={group}
      initialPlayers={players}
      initialGames={games}
      tournaments={Object.fromEntries(statuses)}
      outcomes={Object.fromEntries(outcomes)}
      evenings={joinedEvenings(closed, withTransfers)}
      playerStats={stats}
      winRecords={cashRecords}
      winRecordPlayers={winRecordPlayers}
      currentUserId={user?.id ?? null}
    />
  )
}
