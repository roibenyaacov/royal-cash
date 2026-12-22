import type { SupabaseClient } from '@supabase/supabase-js'
import type { Game } from '@/lib/domain/types'
import { getMyActiveGames } from '@/lib/db/games'
import type {
  TournamentDisplay,
  TournamentEvent,
  TournamentLevel,
  TournamentPhase,
  TournamentState,
  TvDevice,
} from '@/lib/tournament/types'

/** The database said no, with one of its codes (`version_conflict`, `host_only`…). */
export class TournamentError extends Error {
  constructor(public code: string) {
    super(code)
    this.name = 'TournamentError'
  }
}

async function call<T>(
  supabase: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw error
  const code = (data as { error?: string } | null)?.error
  if (code) throw new TournamentError(code)
  return data as T
}

export type TournamentSettings = {
  name: string
  buy_in: number
  starting_stack: number
  levels: TournamentLevel[]
  scheduled_at: string | null
  rebuy_until_level: number | null
  payout_percents: number[] | null
  show_pot_on_display: boolean
}

export const getTournamentState = (supabase: SupabaseClient, gameId: string) =>
  call<TournamentState>(supabase, 'get_tournament_state', { p_game_id: gameId })

export const createTournament = (
  supabase: SupabaseClient,
  groupId: string,
  commandId: string,
  settings: Partial<TournamentSettings>,
  playerIds: string[],
) =>
  call<TournamentState>(supabase, 'create_tournament', {
    p_group_id: groupId,
    p_command_id: commandId,
    p_settings: settings,
    p_player_ids: playerIds,
  })

export const updateTournament = (
  supabase: SupabaseClient,
  gameId: string,
  commandId: string,
  version: number,
  patch: Partial<TournamentSettings>,
) =>
  call<TournamentState>(supabase, 'update_tournament_settings', {
    p_game_id: gameId,
    p_command_id: commandId,
    p_expected_version: version,
    p_patch: patch,
  })

export type ClockAction = 'start' | 'pause' | 'resume' | 'adjust' | 'next' | 'prev'

export const tournamentClock = (
  supabase: SupabaseClient,
  gameId: string,
  commandId: string,
  version: number,
  action: ClockAction,
  deltaSec = 0,
) =>
  call<TournamentState>(supabase, 'tournament_clock', {
    p_game_id: gameId,
    p_command_id: commandId,
    p_expected_version: version,
    p_action: action,
    p_delta_sec: deltaSec,
  })

export async function getTournamentEvents(
  supabase: SupabaseClient,
  gameId: string,
): Promise<TournamentEvent[]> {
  const { data, error } = await supabase
    .from('tournament_events')
    .select('id, type, payload, actor, created_at, undone_at')
    .eq('game_id', gameId)
    .order('id', { ascending: true })
  if (error) throw error
  return (data ?? []) as TournamentEvent[]
}

export type TournamentStatus = { state: TournamentPhase; scheduledAt: string | null }

/** Where each of these games' tournaments stands. Asks nothing when none is one. */
export async function getTournamentStatuses(
  supabase: SupabaseClient,
  games: Game[],
): Promise<Map<string, TournamentStatus>> {
  const ids = games.filter((g) => g.kind === 'tournament').map((g) => g.id)
  if (ids.length === 0) return new Map()
  const { data, error } = await supabase
    .from('tournaments')
    .select('game_id, state, scheduled_at')
    .in('game_id', ids)
  if (error) throw error
  return new Map(
    (data ?? []).map((r) => [
      r.game_id as string,
      { state: r.state as TournamentPhase, scheduledAt: r.scheduled_at as string | null },
    ]),
  )
}

/**
 * The games being played right now, in every group: open cash tables and
 * tournaments whose clock has started. One still waiting, or planned for
 * another day, is not live.
 */
export async function getMyLiveGames(supabase: SupabaseClient): Promise<Game[]> {
  const games = await getMyActiveGames(supabase)
  const statuses = await getTournamentStatuses(supabase, games).catch(
    () => new Map<string, TournamentStatus>(),
  )
  return games.filter((g) => {
    if (g.kind !== 'tournament') return true
    const state = statuses.get(g.id)?.state
    return state === 'running' || state === 'paused'
  })
}

// ----- televisions -----

export type TvPairing =
  | { status: 'paired' }
  | {
      status: 'unpaired'
      device_token: string
      code: string
      secret: string
      expires_in_sec: number
    }

export const createTvPairing = (supabase: SupabaseClient, deviceToken: string | null) =>
  call<TvPairing>(supabase, 'create_tv_pairing', { p_device_token: deviceToken })

export const getTournamentDisplay = (supabase: SupabaseClient, deviceToken: string) =>
  call<Exclude<TournamentDisplay, { error: string }>>(supabase, 'get_tournament_display', {
    p_device_token: deviceToken,
  })

export const claimTv = (supabase: SupabaseClient, code: string, gameId: string, name: string) =>
  call<{ tv_id: string }>(supabase, 'claim_tv', { p_code: code, p_game_id: gameId, p_name: name })

export const listGroupTvs = (supabase: SupabaseClient, groupId: string) =>
  call<TvDevice[]>(supabase, 'list_group_tvs', { p_group_id: groupId })

export const showOnTv = (supabase: SupabaseClient, tvId: string, gameId: string | null) =>
  call<unknown>(supabase, 'show_on_tv', { p_tv_id: tvId, p_game_id: gameId })

export const renameTv = (supabase: SupabaseClient, tvId: string, name: string) =>
  call<unknown>(supabase, 'rename_tv', { p_tv_id: tvId, p_name: name })

export const revokeTv = (supabase: SupabaseClient, tvId: string) =>
  call<unknown>(supabase, 'revoke_tv', { p_tv_id: tvId })
