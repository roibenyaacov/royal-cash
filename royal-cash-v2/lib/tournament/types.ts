export type TournamentLevel = {
  kind: 'level' | 'break'
  duration_sec: number
  small_blind: number | null
  big_blind: number | null
  ante?: number | null
}

export type TournamentPlayer = {
  player_id: string
  entries: number
  out: boolean
  busted_at: string | null
  /** Null while still playing; the last one standing is 1. */
  place: number | null
}

/** How the last ones split the money, instead of playing to the end. */
export type TournamentDeal = {
  prizes: { player_id: string; amount: number }[]
  winner_id: string | null
}

export type TournamentPhase = 'lobby' | 'running' | 'paused' | 'finished'

/** What get_tournament_state answers with (migration 041). */
export type TournamentState = {
  server_now_ms: number
  game_id: string
  group_id: string
  name: string
  date: string
  buy_in: number
  currency: 'ILS' | 'USD' | 'EUR'
  state: TournamentPhase
  version: number
  elapsed_ms: number
  running: boolean
  scheduled_at: string | null
  started_at: string | null
  paused_at: string | null
  finished_at: string | null
  starting_stack: number
  rebuy_until_level: number | null
  rebuy_close_ms: number | null
  rebuy_open: boolean
  payout_percents: number[] | null
  show_pot_on_display: boolean
  created_by: string | null
  can_edit: boolean
  players_left: number
  entries: number
  pot: number
  prizes: number[]
  /** Set only when it ended in a split. Missing before migration 044. */
  deal?: TournamentDeal | null
  levels: TournamentLevel[]
  players: TournamentPlayer[]
}

/** What a television gets (get_tournament_display): no names, no results. */
export type TournamentDisplay =
  | { error: string }
  | { status: 'unpaired'; code_expired: boolean }
  | { status: 'waiting'; tv_name: string }
  | ({ status: 'show'; tv_name: string; players: number; pot: number | null } & Pick<
      TournamentState,
      | 'server_now_ms'
      | 'name'
      | 'state'
      | 'version'
      | 'elapsed_ms'
      | 'running'
      | 'scheduled_at'
      | 'paused_at'
      | 'starting_stack'
      | 'rebuy_close_ms'
      | 'players_left'
      | 'entries'
      | 'levels'
    >)

export type TournamentEvent = {
  id: number
  /** The tap that made it; null on rows the server adds by itself. */
  command_id: string | null
  type:
    | 'created'
    | 'start'
    | 'pause'
    | 'resume'
    | 'adjust'
    | 'next'
    | 'prev'
    | 'settings'
    | 'bust'
    | 'rebuy'
    | 'late_entry'
    | 'entry_removed'
    | 'finish'
    | 'undo'
  payload: Record<string, unknown>
  actor: string | null
  created_at: string
  undone_at: string | null
}

export type TvDevice = {
  id: string
  name: string
  game_id: string | null
  last_seen_at: string
}
