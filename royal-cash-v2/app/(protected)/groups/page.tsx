import { randomUUID } from 'node:crypto'
import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { getGroups } from '@/lib/db/groups'
import { getMyLiveGames, getTournamentState } from '@/lib/db/tournaments'
import { getEveningToClose } from '@/lib/db/night'
import { getPlayerGroupStats } from '@/lib/db/stats'
import { getProfile } from '@/lib/db/profile'
import { getGroupPlayers, getPlayersByIds } from '@/lib/db/players'
import {
  getGroupNights,
  getGroupSummaries,
  getLiveGameSnapshot,
  type GroupSummary,
} from '@/lib/db/home'
import { buildBoard, summarizeNight, type Night } from '@/lib/display/home-board'
import { HOME_GROUP_COOKIE } from '@/lib/home-group'
import type { HomePlayer } from '@/components/home/group-stats'
import GroupsClient, { type HomeData } from './groups-client'
import type { Game, Player, PlayerGroupStats } from '@/lib/domain/types'

const toHomePlayer = (p: Player): HomePlayer => ({
  id: p.id,
  name: p.display_name,
  avatarSeed: p.linked_user_id ?? p.id,
  imageUrl: p.avatar_url ?? null,
  linked: !!p.linked_user_id,
})

// Home is one group: the one picked last (kept in a cookie), else the one
// played most recently. Everything below the title belongs to that group.
export default async function GroupsPage() {
  const supabase = await createClient()

  const [groups, activeGames, summaries, { data: { user } }, cookieStore] = await Promise.all([
    getGroups(supabase).catch(() => []),
    getMyLiveGames(supabase).catch(() => [] as Game[]),
    getGroupSummaries(supabase).catch(() => new Map<string, GroupSummary>()),
    supabase.auth.getUser(),
    cookies(),
  ])

  // Not awaited here: it is read along with the group, not before it.
  const firstNameOf = async () => {
    const profile = user ? await getProfile(supabase, user.id).catch(() => null) : null
    const fullName =
      profile?.full_name || (user?.user_metadata?.full_name as string | undefined) || ''
    return fullName.trim().split(/\s+/)[0] ?? ''
  }

  if (groups.length === 0) {
    return <GroupsClient initialGroups={[]} firstName={await firstNameOf()} home={null} renderId={randomUUID()} />
  }

  const lastPlayed = (id: string) => summaries.get(id)?.lastGameDate ?? ''
  const ordered = [...groups].sort((a, b) => lastPlayed(b.id).localeCompare(lastPlayed(a.id)))
  const picked = cookieStore.get(HOME_GROUP_COOKIE)?.value
  const group = ordered.find((g) => g.id === picked) ?? ordered[0]

  const visible = new Set(groups.map((g) => g.id))
  const live = activeGames.filter((g) => visible.has(g.group_id))
  // A group can run a cash table and a tournament side by side; oldest first.
  const liveHere = live
    .filter((g) => g.group_id === group.id)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
  // One row per other group with a table open, its newest one (they come newest first).
  const liveElsewhere = live.filter(
    (g, i) => g.group_id !== group.id && live.findIndex((o) => o.group_id === g.group_id) === i,
  )

  const [firstName, players, stats, nights, evening, liveDetails] = await Promise.all([
    firstNameOf(),
    getGroupPlayers(supabase, group.id).catch(() => [] as Player[]),
    getPlayerGroupStats(supabase, group.id).catch(() => [] as PlayerGroupStats[]),
    getGroupNights(supabase, group.id).catch(() => ({ recent: [] as Night[], cash: [] as Night[] })),
    getEveningToClose(supabase, group.id, new Date().getTime()).catch(() => null),
    Promise.all(
      liveHere.map(async (g) => {
        if (g.kind === 'tournament') {
          const tournament = await getTournamentState(supabase, g.id).catch(() => null)
          return tournament && { kind: 'tournament' as const, gameId: g.id, tournament }
        }
        const [snapshot, seatedIds] = await Promise.all([
          getLiveGameSnapshot(supabase, g.id).catch(() => null),
          supabase
            .from('game_players')
            .select('player_id')
            .eq('game_id', g.id)
            .then(({ data }) => (data ?? []).map((r) => r.player_id as string)),
        ])
        return {
          gameId: g.id,
          kind: 'cash' as const,
          currency: g.currency,
          createdAt: g.created_at,
          snapshot,
          seatedIds,
        }
      }),
    ),
  ])

  // Results can name a one-night player the roster no longer lists.
  const rosterIds = new Set(players.map((p) => p.id))
  const missing = Array.from(
    new Set([...nights.recent, ...nights.cash].flatMap((n) => n.results.map((r) => r.playerId)).filter((id) => !rosterIds.has(id))),
  )
  const others = missing.length
    ? await getPlayersByIds(supabase, missing).catch(() => [] as Player[])
    : []

  const showTable = group.show_group_table ?? false

  const home: HomeData = {
    group: { id: group.id, name: group.name },
    chips: ordered.map((g) => ({
      id: g.id,
      name: g.name,
      live: live.some((l) => l.group_id === g.id),
    })),
    lastNightDate: summaries.get(group.id)?.lastGameDate ?? null,
    players: players.map(toHomePlayer),
    roster: players,
    stats,
    currentUserId: user?.id ?? null,
    // Groups that predate migration 035 behave as "everyone may remove".
    canRemovePlayers: group.owner_id === user?.id || group.members_can_remove_players !== false,
    extraPlayers: others.map(toHomePlayer),
    live: liveDetails.filter((g) => g != null),
    evening,
    liveIds: live.map((g) => g.id),
    liveElsewhere: liveElsewhere.map((g) => ({
      gameId: g.id,
      groupId: g.group_id,
      groupName: groups.find((o) => o.id === g.group_id)?.name ?? '',
    })),
    // The table counts cash nights only; tournaments are scored apart.
    board: showTable ? buildBoard(nights.cash) : null,
    boardNights: nights.cash.length,
    recent: nights.recent.map(summarizeNight),
  }

  return <GroupsClient initialGroups={groups} firstName={firstName} home={home} renderId={randomUUID()} />
}
