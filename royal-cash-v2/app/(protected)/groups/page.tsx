import { createClient } from '@/lib/supabase/server'
import { getGroups } from '@/lib/db/groups'
import { getMyActiveGames } from '@/lib/db/games'
import { getProfile } from '@/lib/db/profile'
import {
  getGroupSummaries,
  getLiveGameSnapshot,
  type GroupSummary,
} from '@/lib/db/home'
import GroupsClient from './groups-client'
import type { LiveGame } from '@/components/groups/live-game-card'
import type { Game } from '@/lib/domain/types'

export default async function GroupsPage() {
  const supabase = await createClient()

  const [groups, activeGames, summaries, { data: { user } }] = await Promise.all([
    getGroups(supabase).catch(() => []),
    getMyActiveGames(supabase).catch(() => [] as Game[]),
    getGroupSummaries(supabase).catch(() => new Map<string, GroupSummary>()),
    supabase.auth.getUser(),
  ])

  const groupNames = new Map(groups.map((g) => [g.id, g.name]))
  const liveGames: LiveGame[] = activeGames
    .filter((g) => groupNames.has(g.group_id))
    .map((g) => ({
      id: g.id,
      groupId: g.group_id,
      groupName: groupNames.get(g.group_id) ?? '',
      name: g.name,
      currency: g.currency,
      createdAt: g.created_at,
    }))

  const [profile, snapshot] = await Promise.all([
    user ? getProfile(supabase, user.id).catch(() => null) : null,
    liveGames[0]
      ? getLiveGameSnapshot(supabase, liveGames[0].id).catch(() => null)
      : null,
  ])

  const fullName =
    profile?.full_name ||
    (user?.user_metadata?.full_name as string | undefined) ||
    ''
  const firstName = fullName.trim().split(/\s+/)[0] ?? ''

  return (
    <GroupsClient
      initialGroups={groups}
      summaries={Object.fromEntries(summaries)}
      liveGames={liveGames}
      liveSnapshot={snapshot}
      firstName={firstName}
    />
  )
}
