import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'

/**
 * The row an earlier copy of this same request saved, if that is why the
 * insert was refused. The client picks the row's id, so when a phone loses the
 * answer and sends again, the second insert meets the first one's row.
 * `match` has to fit too, so an id can never stand for another row.
 */
export async function alreadySaved<T>(
  supabase: SupabaseClient,
  table: string,
  error: PostgrestError,
  match: Record<string, string | number | null | undefined>,
): Promise<T | null> {
  if (error.code !== '23505' || !match.id) return null
  const { data } = await supabase.from(table).select('*').eq('id', match.id).maybeSingle()
  if (!data) return null
  const same = Object.entries(match).every(([key, value]) => (data[key] ?? null) === (value ?? null))
  return same ? (data as T) : null
}
