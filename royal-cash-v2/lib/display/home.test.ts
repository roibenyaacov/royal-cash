import { describe, expect, it } from 'vitest'
import { formatOpenedAt, greetingKey } from './home'

describe('greetingKey', () => {
  it('splits the day at 5, 12, 17 and 22', () => {
    expect(greetingKey(4)).toBe('greetingNight')
    expect(greetingKey(5)).toBe('greetingMorning')
    expect(greetingKey(12)).toBe('greetingAfternoon')
    expect(greetingKey(17)).toBe('greetingEvening')
    expect(greetingKey(22)).toBe('greetingNight')
  })
})

describe('formatOpenedAt', () => {
  const now = new Date(2026, 11, 18, 23, 30)

  it('shows the time for a table opened today', () => {
    expect(formatOpenedAt(new Date(2026, 11, 18, 20, 5).toISOString(), now, 'היום')).toBe(
      'היום 20:05',
    )
  })

  it('shows day and month for an older table', () => {
    expect(formatOpenedAt(new Date(2026, 7, 14, 21, 0).toISOString(), now, 'היום')).toBe('14/08')
  })

  it('survives a bad timestamp', () => {
    expect(formatOpenedAt('nope', now, 'היום')).toBe('—')
  })
})
