import { describe, expect, it } from 'vitest'
import {
  autoPercents,
  buildLevels,
  estimateMinutes,
  expectedChips,
  nextLevel,
  rebuyCloseMs,
  startMs,
} from './structure'
import {
  actualStarts,
  elapsedAt,
  bannerFor,
  estimateFinish,
  formatClock,
  formatDuration,
  nextOffset,
  positionAt,
  slipMinutes,
  soundCue,
} from './clock'
import { atMinutes, daysUntil, defaultTournamentName, stepBuyIn } from './setup'
import type { TournamentEvent, TournamentState } from './types'

const MIN = 60_000
const regular = buildLevels(10_000, 15, 1, 10)

describe('structure', () => {
  it('matches the length table of the spec for 9 players', () => {
    const length = (stack: number, minutes: number) =>
      formatDuration(
        estimateMinutes(buildLevels(stack, minutes, 1, 10), expectedChips(9, 0, stack, true)),
      )
    expect(length(5_000, 10)).toBe('2:10')
    expect(length(10_000, 15)).toBe('3:20')
    expect(length(15_000, 20)).toBe('4:50')
  })

  it('puts breaks after levels 4, 4+8 and 4+7+10', () => {
    const after = (breaks: number) => {
      let n = 0
      return buildLevels(10_000, 15, breaks, 10).flatMap((l) => (l.kind === 'level' ? (n++, []) : [n]))
    }
    expect([after(0), after(1), after(2), after(3)]).toEqual([[], [4], [4, 8], [4, 7, 10]])
  })

  it('doubles the blinds for 20,000 and always has 15 levels', () => {
    const levels = buildLevels(20_000, 15, 0, 10)
    expect(levels).toHaveLength(15)
    expect(levels[0]).toMatchObject({ small_blind: 100, big_blind: 200 })
  })

  it('closes re-entry as the break starts', () => {
    expect(rebuyCloseMs(regular, 4)).toBe(60 * MIN)
    expect(rebuyCloseMs(regular, null)).toBeNull()
  })

  it('continues the blinds ladder', () => {
    const next = (small: number) =>
      nextLevel({ kind: 'level', duration_sec: 900, small_blind: small, big_blind: small * 2 }).small_blind
    expect([next(75), next(800), next(4000), next(8000), next(25)]).toEqual([80, 1000, 5000, 10000, 30])
  })

  it('splits prizes by the number of players', () => {
    expect([autoPercents(4), autoPercents(6), autoPercents(12)]).toEqual([[100], [65, 35], [50, 30, 20]])
  })
})

describe('position', () => {
  it('opens on the full level and moves on exactly at its end', () => {
    expect(formatClock(positionAt(regular, 0)!.remainingMs)).toBe('15:00')
    expect(positionAt(regular, 15 * MIN - 1)!.number).toBe(1)
    expect(positionAt(regular, 15 * MIN)!.number).toBe(2)
  })

  it('knows what is next around a break', () => {
    const four = positionAt(regular, 50 * MIN)!
    expect(four).toMatchObject({ number: 4, nextNumber: 5, breakInMs: 10 * MIN, isBreak: false })
    const pause = positionAt(regular, 62 * MIN)!
    expect(pause).toMatchObject({ number: 4, isBreak: true, nextNumber: 5, breakInMs: null })
    expect(pause.nextLevel!.big_blind).toBe(400)
  })

  it('lets the last level run on', () => {
    const end = startMs(regular, regular.length)
    expect(positionAt(regular, end + 3 * MIN)).toMatchObject({
      number: 15,
      isLast: true,
      remainingMs: 0,
      overtimeMs: 3 * MIN,
      nextLevel: null,
    })
  })
})

describe('time', () => {
  it('runs with the server and stands still while paused', () => {
    const reading = { elapsed_ms: 1000, server_now_ms: 50_000, running: true }
    expect(elapsedAt(reading, 53_000)).toBe(4000)
    expect(elapsedAt({ ...reading, running: false }, 53_000)).toBe(1000)
  })

  it('corrects a wrong phone clock but ignores a slow answer', () => {
    // The phone is an hour behind; the answer took 200ms.
    const offset = nextOffset(null, 0, 200, 3_600_100)
    expect(offset).toBe(3_600_000)
    // 4 seconds on the way: anything within ±2s proves nothing.
    expect(nextOffset(offset, 10_000, 14_000, 3_600_000 + 13_500)).toBe(offset)
    // The phone's clock was moved.
    expect(nextOffset(offset, 0, 100, 50)).toBe(0)
  })
})

const start = new Date(2026, 11, 24, 20, 30).getTime()
const at = (minutes: number) => new Date(start + minutes * MIN).toISOString()
let id = 0
const ev = (type: TournamentEvent['type'], minutes: number, payload = {}): TournamentEvent => ({
  id: ++id,
  command_id: null,
  type,
  payload,
  actor: null,
  created_at: at(minutes),
  undone_at: null,
})
const clockOf = (ms: number | null) =>
  ms == null ? null : new Date(ms).toTimeString().slice(0, 5)

describe('hours that move', () => {
  const base = {
    state: 'running',
    levels: regular,
    entries: 11,
    players_left: 6,
    players: Array(9).fill({}),
    starting_stack: 10_000,
    rebuy_until_level: 4,
    rebuy_close_ms: 60 * MIN,
  } as unknown as TournamentState

  it('ends at the planned hour, and later by what was paused', () => {
    expect(clockOf(estimateFinish(base, base.players.length, 50 * MIN, start + 50 * MIN))).toBe('23:50')
    expect(clockOf(estimateFinish({ ...base, entries: 12 }, base.players.length, 50 * MIN, start + 52 * MIN))).toBe('00:12')
    expect(slipMinutes(at(0), 50 * MIN, start + 52 * MIN)).toBe(2)
  })

  it('never ends in the past', () => {
    const late = estimateFinish({ ...base, players_left: 2 }, base.players.length, 400 * MIN, start + 400 * MIN)
    expect(late).toBeGreaterThanOrEqual(start + 400 * MIN)
  })

  it('reads back when each level began, pause included', () => {
    // The spec's example: a 3 minute pause during level 4.
    const began = actualStarts(
      regular,
      [ev('start', 0), ev('pause', 50), ev('resume', 53)],
      start + 80 * MIN,
    )
    expect(began.slice(0, 7).map(clockOf)).toEqual([
      '20:30', '20:45', '21:00', '21:15', '21:33', '21:43', null,
    ])
  })

  it('follows a skipped level and its undo', () => {
    const begin = ev('start', 0)
    const next = ev('next', 5, { shift_ms: 10 * MIN })
    const undo = ev('undo', 7, { event_id: next.id })
    expect(clockOf(actualStarts(regular, [begin, next], start + 6 * MIN)[1])).toBe('20:35')
    expect(actualStarts(regular, [begin, next, undo], start + 8 * MIN)[1]).toBeNull()
  })
})

describe('sound', () => {
  it('warns a minute before and sounds at the change', () => {
    expect(soundCue(regular, 14 * MIN - 100, 14 * MIN + 100)).toBe('warning')
    expect(soundCue(regular, 14 * MIN + 100, 14 * MIN + 400)).toBeNull()
    expect(soundCue(regular, 15 * MIN - 100, 15 * MIN + 100)).toBe('change')
    expect(soundCue(regular, 20 * MIN, 0)).toBeNull()
  })

  it('does not warn on one-minute levels, or at the end of the last', () => {
    const short = buildLevels(10_000, 1, 0, 10)
    expect(soundCue(short, 0, 200)).toBeNull()
    const end = startMs(regular, regular.length)
    expect(soundCue(regular, end - MIN - 100, end - MIN + 100)).toBeNull()
  })
})

describe('setup', () => {
  it('names the tournament by its day', () => {
    const day = new Date(2026, 11, 24)
    expect(defaultTournamentName(day, 'he', 'טורניר')).toBe('טורניר חמישי 24/12')
    expect(defaultTournamentName(day, 'he', 'טורניר', ['טורניר חמישי 24/12'])).toBe('טורניר חמישי 24/12 (2)')
  })

  it('counts calendar days, not hours', () => {
    const now = new Date(2026, 11, 24, 23, 0)
    expect(daysUntil(atMinutes(new Date(2026, 11, 25), 30), now)).toBe(1)
  })

  it('steps through usual buy-ins from any amount', () => {
    expect([stepBuyIn(100, 1), stepBuyIn(100, -1), stepBuyIn(35, 1), stepBuyIn(5, -1)]).toEqual([120, 90, 40, 5])
  })
})

describe('the line above the clock', () => {
  const levels: TournamentState['levels'] = [
    { kind: 'level', duration_sec: 600, small_blind: 50, big_blind: 100 },
    { kind: 'level', duration_sec: 600, small_blind: 75, big_blind: 150 },
    { kind: 'break', duration_sec: 300, small_blind: null, big_blind: null },
    { kind: 'level', duration_sec: 600, small_blind: 100, big_blind: 200 },
  ]
  const at = (sec: number, over: Partial<TournamentState> = {}) =>
    bannerFor({ state: 'running', levels, rebuy_close_ms: null, ...over }, positionAt(levels, sec * 1000)!)?.kind

  it('says what is about to change, and only then', () => {
    expect(at(10)).toBeUndefined()
    expect(at(545)).toBe('levelSoon')
    expect(at(602)).toBe('nextHand')
    expect(at(1150)).toBe('breakSoon')
    expect(at(1300)).toBe('break')
    expect(at(2099)).toBeUndefined()
    expect(at(2500)).toBeUndefined()
  })
  it('warns through the whole level that re-entry closes with it', () => {
    expect(at(800, { rebuy_close_ms: 1_200_000 })).toBe('rebuyClosing')
    expect(at(300, { rebuy_close_ms: 1_200_000 })).toBeUndefined()
  })
  it('puts a stopped clock above everything', () => {
    expect(at(1300, { state: 'paused' })).toBe('paused')
  })
})

describe('the end shown on a television', () => {
  it('matches the phone before the start, from what a television is told', () => {
    const levels = buildLevels(10_000, 15, 1, 10)
    const tv = {
      state: 'lobby' as const,
      levels,
      rebuy_close_ms: 3_600_000,
      entries: 10,
      players_left: 10,
      starting_stack: 10_000,
    }
    const closed = { ...tv, rebuy_close_ms: null }
    expect(estimateFinish(tv, 10, 0, 0)).toBeGreaterThan(estimateFinish(closed, 10, 0, 0))
  })
})
