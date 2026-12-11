import { describe, expect, it } from 'vitest'
import { defaultGameName } from './game-name'

describe('defaultGameName', () => {
  const friday = new Date(2026, 11, 11) // 11 Dec 2026, a Friday

  it('uses the weekday and the date', () => {
    expect(defaultGameName(friday, 'he')).toBe('יום שישי 11.12.26')
    expect(defaultGameName(friday, 'en')).toBe('Friday 11.12.26')
  })

  it('numbers a second table on the same day', () => {
    expect(defaultGameName(friday, 'en', ['Friday 11.12.26'])).toBe('Friday 11.12.26 (2)')
    expect(
      defaultGameName(friday, 'en', ['Friday 11.12.26', 'Friday 11.12.26 (2)']),
    ).toBe('Friday 11.12.26 (3)')
  })
})
