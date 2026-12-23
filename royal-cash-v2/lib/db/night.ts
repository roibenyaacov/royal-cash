import type { SupabaseClient } from '@supabase/supabase-js'
import { eveningsToClose, type NightGame } from '@/lib/calculations/night'
import type { Game } from '@/lib/domain/types'
import { getTournamentStatuses, type TournamentStatus } from './tournaments'

export type NightRow = Pick<
  Game,
  'id' | 'name' | 'kind' | 'date' | 'currency' | 'status' | 'created_at' | 'closed_at' | 'finalized_at'
>
const COLUMNS = 'id, name, kind, date, currency, status, created_at, closed_at, finalized_at'

/** Where each game stands in its evening. A tournament nobody started is not part of one yet. */
export function toNightGames(games: NightRow[], tournaments: Map<string, TournamentStatus>): NightGame[] {
  return games.flatMap((g): NightGame[] => {
    const kind = g.kind === 'tournament' ? ('tournament' as const) : ('cash' as const)
    const base = { id: g.id, name: g.name, kind, date: g.date, currency: g.currency, saved: !!g.finalized_at }
    if (g.status === 'closed') return [{ ...base, stage: 'closed' }]
    const phase = tournaments.get(g.id)?.state
    if (g.status !== 'active' || (kind === 'tournament' && (!phase || phase === 'lobby'))) return []
    return [{ ...base, stage: phase === 'finished' ? 'over' : 'open' }]
  })
}

const read = async (supabase: SupabaseClient, rows: NightRow[]) =>
  toNightGames(rows, await getTournamentStatuses(supabase, rows.filter((g) => g.status === 'active')))

/** Every game of this evening: open, over and closed. */
export async function getNight(
  supabase: SupabaseClient,
  of: Pick<Game, 'group_id' | 'date' | 'currency'>,
): Promise<NightGame[]> {
  const { data, error } = await supabase
    .from('games')
    .select(COLUMNS)
    .eq('group_id', of.group_id)
    .eq('date', of.date)
    .eq('currency', of.currency)
  if (error) throw error
  return read(supabase, (data ?? []) as NightRow[])
}

const RECENT_GAMES = 20
const RECENT_DAYS = 3

/** The group's evening that still has to be closed, if there is one from the last days. */
export async function getEveningToClose(
  supabase: SupabaseClient,
  groupId: string,
  now: number,
): Promise<NightGame[] | null> {
  const { data, error } = await supabase
    .from('games')
    .select(COLUMNS)
    .eq('group_id', groupId)
    .gte('date', new Date(now - RECENT_DAYS * 86_400_000).toISOString().slice(0, 10))
    .order('date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(RECENT_GAMES)
  if (error) throw error
  return eveningsToClose(await read(supabase, (data ?? []) as NightRow[]))[0] ?? null
}
