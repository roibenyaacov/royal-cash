import type { Locale } from '@/lib/i18n/types'

const pad = (n: number) => String(n).padStart(2, '0')

export function dayMonth(date: Date): string {
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}`
}

/** "חמישי" / "Thursday": without the word for "day" that Hebrew adds. */
export function weekday(date: Date, locale: Locale): string {
  const name = date.toLocaleDateString(locale === 'en' ? 'en-US' : 'he-IL', { weekday: 'long' })
  return name.replace(/^יום\s+/, '')
}

/** "טורניר חמישי 24/12", numbered when the group already has one that day. */
export function defaultTournamentName(
  date: Date,
  locale: Locale,
  word: string,
  taken: string[] = [],
): string {
  const base = `${word} ${weekday(date, locale)} ${dayMonth(date)}`
  const used = new Set(taken.map((n) => n.trim()))
  if (!used.has(base)) return base
  for (let i = 2; ; i++) {
    if (!used.has(`${base} (${i})`)) return `${base} (${i})`
  }
}

/** Local midnight `days` after `from`. */
export function addDays(from: Date, days: number): Date {
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() + days)
}

export function sameDay(a: Date, b: Date): boolean {
  return addDays(a, 0).getTime() === addDays(b, 0).getTime()
}

/** `minutes` after midnight on `day`, by the wall clock. */
export function atMinutes(day: Date, minutes: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(minutes / 60), minutes % 60)
}

/** Calendar days from `now` to `then`. */
export function daysUntil(then: Date, now: Date): number {
  return Math.round((addDays(then, 0).getTime() - addDays(now, 0).getTime()) / 86_400_000)
}

const BUY_INS = [
  5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 120, 150, 200, 250, 300, 400, 500, 600, 700, 800, 900,
  1000, 1500, 2000, 3000, 5000,
]

/** The next usual buy-in above (or below) this one. */
export function stepBuyIn(value: number, direction: 1 | -1): number {
  const next =
    direction === 1 ? BUY_INS.find((b) => b > value) : BUY_INS.findLast((b) => b < value)
  return next ?? value
}
