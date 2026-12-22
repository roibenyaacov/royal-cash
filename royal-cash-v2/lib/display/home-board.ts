// The numbers behind the group home: the group table and a line per
// recent night. Pure, so the server and the tests share it.

export type NightPlayerResult = {
  playerId: string
  /** Won or lost at the table this night (cash-out minus buy-ins). */
  net: number
  buyIn: number
}

export type Night = {
  gameId: string
  /** games.date, YYYY-MM-DD. */
  date: string
  kind: 'cash' | 'tournament'
  results: NightPlayerResult[]
  /**
   * Who a tournament says won it, or null when the last ones split the money
   * and named nobody. A cash night has none: the biggest profit wins.
   */
  winnerId?: string | null
}

export type BoardRow = {
  playerId: string
  net: number
  nights: number
  /** Nets of this player's last five nights, oldest first. */
  form: number[]
  /** Nights in a row in profit, counting back from their latest night. */
  streak: number
}

export type NightSummary = {
  gameId: string
  date: string
  kind: Night['kind']
  winnerId: string | null
  winnerNet: number
  /** A tournament that ended in a split, with no winner. */
  shared: boolean
  pot: number
  players: number
}

/** Nights newest first, as they come from the database. */
function perPlayer(nights: Night[]): Map<string, number[]> {
  const byPlayer = new Map<string, number[]>()
  // Walk oldest to newest so each list ends with the latest night.
  for (let i = nights.length - 1; i >= 0; i--) {
    for (const r of nights[i].results) {
      const list = byPlayer.get(r.playerId) ?? []
      list.push(r.net)
      byPlayer.set(r.playerId, list)
    }
  }
  return byPlayer
}

function streakOf(nets: number[]): number {
  let streak = 0
  for (let i = nets.length - 1; i >= 0 && nets[i] > 0; i--) streak++
  return streak
}

/** The group table: total profit across the given nights, best first. */
export function buildBoard(nights: Night[]): BoardRow[] {
  return [...perPlayer(nights)]
    .map(([playerId, nets]) => ({
      playerId,
      net: nets.reduce((a, b) => a + b, 0),
      nights: nets.length,
      form: nets.slice(-5),
      streak: streakOf(nets),
    }))
    .sort((a, b) => b.net - a.net || b.nights - a.nights)
}

export function summarizeNight(night: Night): NightSummary {
  const named = night.winnerId
  const winner =
    named !== undefined
      ? night.results.find((r) => r.playerId === named)
      : night.results.reduce<NightPlayerResult | undefined>(
          (best, r) => (r.net > 0 && (!best || r.net > best.net) ? r : best),
          undefined,
        )
  return {
    gameId: night.gameId,
    date: night.date,
    kind: night.kind,
    winnerId: winner?.playerId ?? null,
    winnerNet: Math.max(0, winner?.net ?? 0),
    shared: named === null,
    pot: night.results.reduce((sum, r) => sum + r.buyIn, 0),
    players: night.results.length,
  }
}
