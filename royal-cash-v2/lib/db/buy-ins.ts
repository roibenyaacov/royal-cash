import type { SupabaseClient } from '@supabase/supabase-js'
import { alreadySaved } from '@/lib/db/already-saved'
import type { BuyIn } from '@/lib/domain/types'

export async function getGameBuyIns(
  supabase: SupabaseClient,
  gameId: string,
): Promise<BuyIn[]> {
  const { data, error } = await supabase
    .from('buy_ins')
    .select('*')
    .eq('game_id', gameId)
    .order('created_at')

  if (error) throw error
  return data ?? []
}

export async function addBuyIn(
  supabase: SupabaseClient,
  gameId: string,
  playerId: string,
  amount: number,
  createdBy: string,
  note?: string,
  // When the client generates the row id up front (optimistic UI), persisting
  // with that same id makes the insert idempotent against the realtime refetch
  // — the optimistic row and the fetched row are one and the same.
  id?: string,
): Promise<BuyIn> {
  const { data, error } = await supabase
    .from('buy_ins')
    .insert({
      ...(id ? { id } : {}),
      game_id: gameId,
      player_id: playerId,
      amount,
      created_by: createdBy,
      note: note ?? null,
    })
    .select()
    .single()

  if (error) {
    const saved = await alreadySaved<BuyIn>(supabase, 'buy_ins', error, { id, game_id: gameId, player_id: playerId, amount })
    if (saved) return saved
    throw error
  }
  return data
}

/** Several buy-ins in one write. The ids are made by the client, as in addBuyIn. */
export async function addBuyIns(
  supabase: SupabaseClient,
  gameId: string,
  createdBy: string,
  rows: { id?: string; playerId: string; amount: number }[],
): Promise<BuyIn[]> {
  if (rows.length === 0) return []
  const { data, error } = await supabase
    .from('buy_ins')
    .insert(
      rows.map((row) => ({
        id: row.id ?? crypto.randomUUID(),
        game_id: gameId,
        player_id: row.playerId,
        amount: row.amount,
        created_by: createdBy,
        note: null,
      })),
    )
    .select()

  if (error) throw error
  return data ?? []
}

export async function removeLatestBuyIn(
  supabase: SupabaseClient,
  gameId: string,
  playerId: string,
  amount?: number,
): Promise<BuyIn | null> {
  let query = supabase
    .from('buy_ins')
    .select('*')
    .eq('game_id', gameId)
    .eq('player_id', playerId)
    .order('created_at', { ascending: false })
    .limit(1)

  if (amount !== undefined) {
    query = supabase
      .from('buy_ins')
      .select('*')
      .eq('game_id', gameId)
      .eq('player_id', playerId)
      .eq('amount', amount)
      .order('created_at', { ascending: false })
      .limit(1)
  }

  const { data: rows, error: selectError } = await query
  if (selectError) throw selectError
  if (!rows || rows.length === 0) return null

  const target = rows[0]
  const { error: deleteError } = await supabase
    .from('buy_ins')
    .delete()
    .eq('id', target.id)

  if (deleteError) throw deleteError
  return target
}
