import type { Locale } from '@/lib/i18n/types'

/**
 * The name a new table gets unless someone types one — the weekday and the
 * date, e.g. "יום שישי 11.12.26". Nobody has to invent a name to start a
 * game, and the history list still reads naturally.
 *
 * When `takenNames` already holds that name (a second table the same day),
 * a running number is appended: "יום שישי 11.12.26 (2)".
 */
export function defaultGameName(
  date: Date,
  locale: Locale,
  takenNames: string[] = [],
): string {
  const weekday = date.toLocaleDateString(locale === 'en' ? 'en-US' : 'he-IL', {
    weekday: 'long',
  })
  const dd = String(date.getDate()).padStart(2, '0')
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const yy = String(date.getFullYear()).slice(-2)
  const base = `${weekday} ${dd}.${mm}.${yy}`

  const taken = new Set(takenNames.map((n) => n.trim()))
  if (!taken.has(base)) return base
  for (let i = 2; i < 100; i++) {
    const candidate = `${base} (${i})`
    if (!taken.has(candidate)) return candidate
  }
  return base
}
