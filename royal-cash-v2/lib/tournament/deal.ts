// Ending a tournament early: the players still in split the prizes that are
// left. Pure, so the screen and the tests share it.
import type { TournamentDeal } from './types'

/** Beyond this many players the chip count takes too long to be worth it. */
export const MAX_BY_CHIPS = 10

/** What is left to split: the prizes of the places nobody has taken yet. */
export const leftToSplit = (prizes: number[], players: number) =>
  prizes.slice(0, players).reduce((s, p) => s + p, 0)

/** The same for everyone; what does not divide goes to the first ones, one each. */
export function evenSplit(total: number, players: number): number[] {
  const each = Math.floor(total / players)
  return Array.from({ length: players }, (_, i) => each + (i < total - each * players ? 1 : 0))
}

/**
 * The usual way to split by chips (ICM): what each stack is worth, given how
 * likely it is to come first, second and so on. In whole units; what rounding
 * leaves goes to the biggest stack.
 */
export function chipSplit(chips: number[], prizes: number[]): number[] {
  const n = chips.length
  const worth = chips.map(() => 0)
  // The chance that exactly these players took the places so far, by bit mask.
  let taken = new Map<number, number>([[0, 1]])
  for (const prize of prizes.slice(0, n)) {
    const next = new Map<number, number>()
    for (const [mask, chance] of taken) {
      const rest = chips.reduce((s, c, i) => (mask & (1 << i) ? s : s + c), 0)
      if (rest <= 0) continue
      for (let i = 0; i < n; i++) {
        if (mask & (1 << i) || chips[i] <= 0) continue
        const p = (chance * chips[i]) / rest
        worth[i] += p * prize
        next.set(mask | (1 << i), (next.get(mask | (1 << i)) ?? 0) + p)
      }
    }
    taken = next
  }
  // A hair under a whole number is that number.
  const whole = worth.map((w) => Math.floor(w + 1e-6))
  whole[chips.indexOf(Math.max(...chips))] += leftToSplit(prizes, n) - whole.reduce((s, w) => s + w, 0)
  return whole
}

/**
 * One amount set by hand, and the others make up the rest, in the proportion
 * they had. Amounts set earlier stay put as long as that is possible.
 */
export function setAmount(
  amounts: number[],
  index: number,
  value: number,
  total: number,
  byHand: number[] = [],
): number[] {
  const set = Math.min(Math.max(0, Math.round(value)), total)
  const others = amounts.map((_, i) => i).filter((i) => i !== index)
  let free = others.filter((i) => !byHand.includes(i))
  const kept = () => others.filter((i) => !free.includes(i)).reduce((s, i) => s + amounts[i], 0)
  if (free.length === 0 || set + kept() > total) free = others
  const rest = total - set - kept()
  const had = free.reduce((s, i) => s + amounts[i], 0)
  const shares = evenSplit(rest, free.length)
  const out = [...amounts]
  out[index] = set
  free.forEach((i, k) => {
    out[i] = had > 0 ? Math.floor((rest * amounts[i]) / had) : shares[k]
  })
  const missing = total - out.reduce((s, a) => s + a, 0)
  if (free.length > 0) out[free[0]] += missing
  return out
}

/** Who split the money: the winner if there is one, then by how much they got. */
export const byDeal = (deal: TournamentDeal): string[] =>
  [...deal.prizes]
    .sort(
      (a, b) =>
        Number(b.player_id === deal.winner_id) - Number(a.player_id === deal.winner_id) || b.amount - a.amount,
    )
    .map((p) => p.player_id)
