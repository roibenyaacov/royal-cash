/** Greeting key for the local hour: 05–12 morning, 12–17 afternoon, 17–22 evening, else night. */
export function greetingKey(
  hour: number,
): 'greetingMorning' | 'greetingAfternoon' | 'greetingEvening' | 'greetingNight' {
  if (hour >= 5 && hour < 12) return 'greetingMorning'
  if (hour >= 12 && hour < 17) return 'greetingAfternoon'
  if (hour >= 17 && hour < 22) return 'greetingEvening'
  return 'greetingNight'
}

/**
 * When a table was opened, for the live card: the time if it was today
 * ("today 20:30"), otherwise the day and month ("14/08"). `today` is the
 * localised word for today.
 */
export function formatOpenedAt(iso: string, now: Date, today: string): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return '—'
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  const pad = (n: number) => String(n).padStart(2, '0')
  return sameDay
    ? `${today} ${pad(d.getHours())}:${pad(d.getMinutes())}`
    : `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`
}

/**
 * How long a table has been running, as hours and minutes ("2:35"). From a
 * day on it is the opening day instead ("14/08"): the table was left open.
 */
export function runningTime(iso: string, now: Date): { clock: string } | { date: string } | null {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return null
  // A phone clock running behind the server's must not show a negative time.
  const minutes = Math.max(0, Math.floor((now.getTime() - d.getTime()) / 60_000))
  const pad = (n: number) => String(n).padStart(2, '0')
  if (minutes >= 24 * 60) return { date: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}` }
  return { clock: `${Math.floor(minutes / 60)}:${pad(minutes % 60)}` }
}
