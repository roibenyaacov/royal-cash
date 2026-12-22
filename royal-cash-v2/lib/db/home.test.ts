import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getGroupNights, HOME_NIGHTS } from './home'

type Row = Record<string, unknown>

/** Just enough of the client for the queries made here. */
function fakeClient(tables: Record<string, Row[]>) {
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])]
    const query = {
      select: () => query,
      eq: (k: string, v: unknown) => ((rows = rows.filter((r) => r[k] === v)), query),
      in: (k: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[k]))), query),
      not: (k: string) => ((rows = rows.filter((r) => r[k] != null)), query),
      order: (k: string) => (k === 'date' && rows.sort((a, b) => (a.date! < b.date! ? 1 : -1)), query),
      limit: (n: number) => ((rows = rows.slice(0, n)), query),
      then: (done: (answer: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(done),
    }
    return query
  }
  const rpc = async () => ({ data: [{ player_id: 'a', game_net: 10, total_buy_in: 50 }], error: null })
  return { from, rpc } as unknown as SupabaseClient
}

describe('getGroupNights', () => {
  it('finds the last cash games behind any number of tournaments', async () => {
    const game = (i: number, kind: string) => ({
      id: `${kind}${i}`, group_id: 'g', kind, finalized_at: 'x',
      date: `2026-${kind === 'cash' ? '01' : '12'}-${String(i + 1).padStart(2, '0')}`,
    })
    const games = [
      ...Array.from({ length: 20 }, (_, i) => game(i, 'tournament')),
      ...Array.from({ length: 7 }, (_, i) => game(i, 'cash')),
    ]
    const { recent, cash } = await getGroupNights(fakeClient({ games }), 'g')
    expect(recent.map((n) => n.kind)).toEqual(Array(HOME_NIGHTS).fill('tournament'))
    expect(cash.map((n) => n.gameId)).toEqual(['cash6', 'cash5', 'cash4', 'cash3', 'cash2'])
  })
})
