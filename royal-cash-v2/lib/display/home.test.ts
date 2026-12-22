import { describe, expect, it } from 'vitest'
import { formatOpenedAt, greetingKey, runningTime } from './home'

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

describe('runningTime', () => {
  const now = new Date(2026, 11, 18, 23, 30)

  it('counts hours and minutes, across midnight too', () => {
    expect(runningTime(new Date(2026, 11, 18, 20, 55).toISOString(), now)).toEqual({ clock: '2:35' })
    expect(
      runningTime(new Date(2026, 11, 18, 21, 0).toISOString(), new Date(2026, 11, 19, 1, 5)),
    ).toEqual({ clock: '4:05' })
  })

  it('never goes negative when the phone clock is behind', () => {
    expect(runningTime(new Date(2026, 11, 18, 23, 32).toISOString(), now)).toEqual({ clock: '0:00' })
  })

  it('gives the opening day once a full day has passed', () => {
    expect(runningTime(new Date(2026, 11, 17, 23, 31).toISOString(), now)).toEqual({ clock: '23:59' })
    expect(runningTime(new Date(2026, 11, 17, 23, 30).toISOString(), now)).toEqual({ date: '17/12' })
  })

  it('survives a bad timestamp', () => {
    expect(runningTime('nope', now)).toBeNull()
  })
})
