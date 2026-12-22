import type { SupabaseClient } from '@supabase/supabase-js'

/** Which of these games keep a list of transfers of their own. */
export async function getGamesWithTransfers(supabase: SupabaseClient, gameIds: string[]): Promise<Set<string>> {
  // A page of answers is 1000 rows at most, so a long history is read in parts.
  const parts = Array.from({ length: Math.ceil(gameIds.length / 25) }, (_, i) => gameIds.slice(i * 25, i * 25 + 25))
  const answers = await Promise.all(
    parts.map(async (part) => {
      const { data, error } = await supabase.from('settlements').select('game_id').in('game_id', part)
      if (error) throw error
      return (data ?? []).map((s) => s.game_id as string)
    }),
  )
  return new Set(answers.flat())
}
