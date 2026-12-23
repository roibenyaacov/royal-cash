import type { SupabaseClient } from '@supabase/supabase-js'
import type { Game } from '@/lib/domain/types'
import { getMyActiveGames } from '@/lib/db/games'
import { byDeal } from '@/lib/tournament/deal'
import type {
  TournamentDeal,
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

// Who is in, out and paid. These carry no version: two phones may record two
// different players at the same moment.

/** In the order they went out: the later, the better the place. */
export type BustItem = { player_id: string; rebuy: boolean }

export const bustPlayers = (supabase: SupabaseClient, gameId: string, commandId: string, items: BustItem[]) =>
  call<TournamentState>(supabase, 'bust_players', {
    p_game_id: gameId,
    p_command_id: commandId,
    p_items: items,
  })

/** One more entry; for someone not in the tournament yet, a late one. */
export const addEntry = (supabase: SupabaseClient, gameId: string, commandId: string, playerId: string) =>
  call<TournamentState>(supabase, 'add_tournament_entry', {
    p_game_id: gameId,
    p_command_id: commandId,
    p_player_id: playerId,
  })

export const removeEntry = (supabase: SupabaseClient, gameId: string, commandId: string, playerId: string) =>
  call<TournamentState>(supabase, 'remove_tournament_entry', {
    p_game_id: gameId,
    p_command_id: commandId,
    p_player_id: playerId,
  })

export const undoEvent = (supabase: SupabaseClient, gameId: string, commandId: string, eventId: number) =>
  call<TournamentState>(supabase, 'undo_tournament_event', {
    p_game_id: gameId,
    p_command_id: commandId,
    p_event_id: eventId,
  })

export const finishTournament = (supabase: SupabaseClient, gameId: string, commandId: string) =>
  call<TournamentState>(supabase, 'finish_tournament', { p_game_id: gameId, p_command_id: commandId })

export const finishWithDeal = (
  supabase: SupabaseClient,
  gameId: string,
  commandId: string,
  deal: TournamentDeal,
) =>
  call<TournamentState>(supabase, 'finish_tournament_deal', {
    p_game_id: gameId,
    p_command_id: commandId,
    p_prizes: deal.prizes,
    p_winner_id: deal.winner_id,
  })

export type TournamentOutcome = {
  /** Null when the last ones split the money and named nobody. */
  winnerId: string | null
  /** Those who split the money; empty when it was played to the end. */
  split: string[]
  /** Everyone by place, best first. Those who split come first, most money first. */
  order: string[]
}

/** How each finished tournament ended. */
export async function getTournamentOutcomes(
  supabase: SupabaseClient,
  ids: string[],
): Promise<Map<string, TournamentOutcome>> {
  // A page of answers is 1000 rows at most, so a long history is read in parts.
  const parts = Array.from({ length: Math.ceil(ids.length / 25) }, (_, i) => ids.slice(i * 25, i * 25 + 25))
  const maps = await Promise.all(parts.map((part) => readOutcomes(supabase, part)))
  return new Map(maps.flatMap((m) => [...m]))
}

async function readOutcomes(supabase: SupabaseClient, ids: string[]): Promise<Map<string, TournamentOutcome>> {
  const [tours, seated, busts] = await Promise.all([
    // Every column: `deal` is there only once migration 044 is.
    supabase.from('tournaments').select('*').in('game_id', ids).eq('state', 'finished'),
    supabase.from('game_players').select('game_id, player_id').in('game_id', ids),
    supabase.from('tournament_busts').select('game_id, player_id, seq').in('game_id', ids),
  ])
  for (const { error } of [tours, seated, busts]) if (error) throw error
  return new Map(
    (tours.data ?? []).map((tour): [string, TournamentOutcome] => {
      const out = (busts.data ?? [])
        .filter((b) => b.game_id === tour.game_id)
        .sort((a, b) => b.seq - a.seq)
        .map((b) => b.player_id as string)
      const left = (seated.data ?? [])
        .filter((p) => p.game_id === tour.game_id && !out.includes(p.player_id))
        .map((p) => p.player_id as string)
      const deal = (tour.deal ?? null) as TournamentDeal | null
      if (!deal) return [tour.game_id, { winnerId: left[0] ?? null, split: [], order: [...left, ...out] }]
      const split = byDeal(deal)
      return [tour.game_id, { winnerId: deal.winner_id, split, order: [...split, ...out] }]
    }),
  )
}

export async function getTournamentEvents(
  supabase: SupabaseClient,
  gameId: string,
): Promise<TournamentEvent[]> {
  const { data, error } = await supabase
    .from('tournament_events')
    .select('id, command_id, type, payload, actor, created_at, undone_at')
    .eq('game_id', gameId)
    .order('id', { ascending: true })
  if (error) throw error
  return (data ?? []) as TournamentEvent[]
}

export type TournamentStatus = { state: TournamentPhase; scheduledAt: string | null }

/** Where each of these games' tournaments stands. Asks nothing when none is one. */
export async function getTournamentStatuses(
  supabase: SupabaseClient,
  games: Pick<Game, 'id' | 'kind'>[],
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
