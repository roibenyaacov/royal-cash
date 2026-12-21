// The numbers behind the group home: the group table, who is on fire, and a
// line per recent night. Pure, so the server and the tests share it.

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

export type HotPlayer = {
  playerId: string
  /** Sum of their last three nights. */
  net: number
  streak: number
  form: number[]
}

export type NightSummary = {
  gameId: string
  date: string
  kind: Night['kind']
  winnerId: string | null
  winnerNet: number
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

/**
 * Who is on fire: the best total over each player's last three nights, among
 * players who were in at least one of the group's last three nights. Null when
 * nobody is up, so the card never celebrates a loss.
 */
export function pickHotPlayer(nights: Night[]): HotPlayer | null {
  const recent = new Set(nights.slice(0, 3).flatMap((n) => n.results.map((r) => r.playerId)))
  let best: HotPlayer | null = null
  for (const [playerId, nets] of perPlayer(nights)) {
    if (!recent.has(playerId)) continue
    const last3 = nets.slice(-3)
    const net = last3.reduce((a, b) => a + b, 0)
    const streak = streakOf(nets)
    if (net <= 0) continue
    if (!best || net > best.net || (net === best.net && streak > best.streak)) {
      best = { playerId, net, streak, form: nets.slice(-5) }
    }
  }
  return best
}

export function summarizeNight(night: Night): NightSummary {
  let winner: NightPlayerResult | null = null
  for (const r of night.results) {
    if (!winner || r.net > winner.net) winner = r
  }
  return {
    gameId: night.gameId,
    date: night.date,
    kind: night.kind,
    winnerId: winner && winner.net > 0 ? winner.playerId : null,
    winnerNet: winner && winner.net > 0 ? winner.net : 0,
    pot: night.results.reduce((sum, r) => sum + r.buyIn, 0),
    players: night.results.length,
  }
}
