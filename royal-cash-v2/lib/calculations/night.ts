import type { Currency } from '@/lib/domain/types'

/** One game of an evening, and how far along it is. */
export type NightGame = {
  id: string
  name: string
  kind: 'cash' | 'tournament'
  date: string
  currency: Currency
  /** `over`: a tournament that has ended and nobody closed yet. */
  stage: 'open' | 'over' | 'closed'
  /** Already in the group's history. */
  saved: boolean
}

/**
 * The evenings waiting to be closed, in the order their games came: more than
 * one game, at least one of them done, and something not in the history yet.
 * A game alone on its date is closed and saved on its own screen.
 */
export function eveningsToClose(games: NightGame[]): NightGame[][] {
  const nights = new Map<string, NightGame[]>()
  for (const g of games) {
    const key = `${g.date} ${g.currency}`
    nights.set(key, [...(nights.get(key) ?? []), g])
  }
  return [...nights.values()].filter(
    (night) => night.length > 1 && night.some((g) => g.stage !== 'open') && night.some((g) => !g.saved),
  )
}

/** Whether another game of the evening is not closed, so nobody knows yet who pays whom. */
export const awaitsOthers = (night: NightGame[], gameId: string): boolean =>
  night.some((g) => g.id !== gameId && g.stage !== 'closed')

const HOUR = 3_600_000
/** A table open for longer than this was left open, not played. */
export const LONGEST_NIGHT = 12 * HOUR
const LONGEST_GAP = 3 * HOUR

const dayBefore = (date: string) =>
  new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)

/**
 * The date a game belongs to. Dates are UTC days, and in Israel a new one begins
 * at two or three in the morning: a game that starts then, while another is still
 * going or has only just closed, belongs to the evening that began the day before.
 */
export function nightDate(
  game: { date: string; start: number },
  others: { date: string; start: number; closed: number | null }[],
): string {
  const before = dayBefore(game.date)
  const same = others.some(
    (o) =>
      o.date === before &&
      o.start <= game.start &&
      game.start - o.start < LONGEST_NIGHT &&
      (o.closed == null || game.start - o.closed < LONGEST_GAP),
  )
  return same ? before : game.date
}
