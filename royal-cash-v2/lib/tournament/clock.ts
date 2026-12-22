import {
  expectedChips,
  expectedLastIndex,
  levelNumbers,
  roundToTen,
  startMs,
} from './structure'
import type { TournamentEvent, TournamentLevel, TournamentState } from './types'

const MINUTE = 60_000

export type ClockPosition = {
  index: number
  level: TournamentLevel
  /** 1-based play level; on a break, the level just played. */
  number: number
  isBreak: boolean
  /** No level after this one: it goes on until someone wins. */
  isLast: boolean
  remainingMs: number
  /** Time past the end of the last level; 0 otherwise. */
  overtimeMs: number
  /** Share of the level still left, 1 → 0. */
  fraction: number
  sinceStartMs: number
  /** The next blinds, skipping a break on the way. */
  nextLevel: TournamentLevel | null
  nextNumber: number | null
  /** Until the next break begins; null if there is none ahead or we are on one. */
  breakInMs: number | null
}

/**
 * Where the clock is. Nothing stores the current level: it follows from the
 * play time alone, so every screen that knows the time agrees on the level.
 */
export function positionAt(levels: TournamentLevel[], elapsedMs: number): ClockPosition | null {
  if (levels.length === 0) return null
  let index = 0
  let start = 0
  while (index < levels.length - 1 && elapsedMs >= start + levels[index].duration_sec * 1000) {
    start += levels[index].duration_sec * 1000
    index++
  }
  const level = levels[index]
  const length = level.duration_sec * 1000
  const numbers = levelNumbers(levels)
  const sinceStartMs = Math.max(0, elapsedMs - start)
  const remainingMs = Math.max(0, length - sinceStartMs)
  const nextIndex = levels.findIndex((l, i) => i > index && l.kind === 'level')
  const breakIndex = levels.findIndex((l, i) => i > index && l.kind === 'break')
  return {
    index,
    level,
    number: numbers[index] ?? numbers.slice(0, index).findLast((n) => n != null) ?? 0,
    isBreak: level.kind === 'break',
    isLast: index === levels.length - 1,
    remainingMs,
    overtimeMs: Math.max(0, sinceStartMs - length),
    fraction: remainingMs / length,
    sinceStartMs,
    nextLevel: nextIndex < 0 ? null : levels[nextIndex],
    nextNumber: nextIndex < 0 ? null : numbers[nextIndex],
    breakInMs:
      level.kind === 'break' || breakIndex < 0 ? null : startMs(levels, breakIndex) - elapsedMs,
  }
}

type ClockReading = { elapsed_ms: number; server_now_ms: number; running: boolean }

/** Play time right now, from the last answer and the server's clock. */
export function elapsedAt(reading: ClockReading, serverNow: number): number {
  return reading.running
    ? reading.elapsed_ms + Math.max(0, serverNow - reading.server_now_ms)
    : reading.elapsed_ms
}

/**
 * How far the phone's clock is from the server's. An answer places the server
 * somewhere inside the round trip, so a new sample replaces the old offset
 * only when it proves it wrong; a slow answer never makes the clock jump.
 */
export function nextOffset(
  current: number | null,
  sentAt: number,
  receivedAt: number,
  serverNow: number,
): number {
  const sample = serverNow - (sentAt + receivedAt) / 2
  const margin = (receivedAt - sentAt) / 2
  return current != null && Math.abs(sample - current) <= margin ? current : sample
}

/** "08:42". Counting down rounds up, so a level opens on its full length. */
export function formatClock(ms: number, up = false): string {
  const total = Math.max(0, up ? Math.floor(ms / 1000) : Math.ceil(ms / 1000))
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`
}

/** "3:20" */
export function formatDuration(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`
}

/** "21:30", on the viewer's own clock face. */
export function formatHour(ms: number): string {
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** The hour play time `atMs` will come: now, plus the play time still to go. */
export function hourAt(atMs: number, elapsedMs: number, serverNow: number): number {
  return serverNow + (atMs - elapsedMs)
}

/** Minutes the evening has slipped from the plan: pauses and clock changes. */
export function slipMinutes(startedAt: string | null, elapsedMs: number, serverNow: number): number {
  if (!startedAt) return 0
  const slip = (serverNow - Date.parse(startedAt) - elapsedMs) / MINUTE
  return Math.trunc(slip)
}

/** What the clock face reads: time left, or time past the end of the last level. */
export function clockFace(position: ClockPosition): string {
  return position.overtimeMs > 0
    ? `+${formatClock(position.overtimeMs, true)}`
    : formatClock(position.remainingMs)
}

/** When the tournament will probably end, as a wall-clock time. */
export function estimateFinish(
  state: Pick<
    TournamentState,
    'state' | 'levels' | 'rebuy_close_ms' | 'entries' | 'starting_stack' | 'players_left'
  >,
  players: number,
  elapsedMs: number,
  serverNow: number,
): number {
  const { levels } = state
  const rebuyOpen = state.rebuy_close_ms != null && elapsedMs < state.rebuy_close_ms
  const chips = expectedChips(players, state.entries, state.starting_stack, rebuyOpen)
  let last = expectedLastIndex(levels, chips)
  const now = positionAt(levels, elapsedMs)
  if (now && state.state !== 'lobby') {
    // Late in the night the players still in say more than the chips do.
    const soonest = now.index + Math.floor(Math.max(0, state.players_left - 1) / 3)
    last = Math.min(levels.length - 1, Math.max(last, soonest))
  }
  const end = Math.max(roundToTen(startMs(levels, last + 1) / MINUTE) * MINUTE, elapsedMs)
  return hourAt(end, elapsedMs, serverNow)
}

/**
 * When each level that has begun really began, read back from the log:
 * pauses, corrections and skipped levels included. Null for levels ahead.
 */
export function actualStarts(
  levels: TournamentLevel[],
  events: TournamentEvent[],
  serverNow: number,
): (number | null)[] {
  const starts = levels.map((_, i) => startMs(levels, i))
  const began: (number | null)[] = levels.map(() => null)
  const shiftOf = new Map<number, number>()
  let elapsed = 0
  let since: number | null = null // wall time the clock last started moving

  const moveTo = (target: number, wallFrom: number, live: boolean) => {
    starts.forEach((s, i) => {
      if (target < s) began[i] = null
      else if (elapsed < s) began[i] = live ? wallFrom + (s - elapsed) : wallFrom
    })
    elapsed = target
  }
  const runUntil = (wall: number) => {
    if (since == null) return
    moveTo(elapsed + Math.max(0, wall - since), since, true)
    since = wall
  }

  for (const e of [...events].sort((a, b) => a.id - b.id)) {
    const at = Date.parse(e.created_at)
    runUntil(at)
    if (e.type === 'start') {
      elapsed = 0
      began.fill(null)
      began[0] = at
      since = at
    } else if (e.type === 'pause' || e.type === 'finish') since = null
    else if (e.type === 'resume') since = at
    else if (e.type === 'adjust' || e.type === 'next' || e.type === 'prev') {
      const shift = Number(e.payload.shift_ms ?? 0)
      shiftOf.set(e.id, shift)
      moveTo(elapsed + shift, at, false)
    } else if (e.type === 'undo') {
      const undone = Number(e.payload.event_id)
      const shift = shiftOf.get(undone)
      if (shift != null) moveTo(Math.max(0, elapsed - shift), at, false)
      if (events.find((x) => x.id === undone)?.type === 'start') {
        since = null
        elapsed = 0
        began.fill(null)
      }
    }
  }
  runUntil(serverNow)
  return began
}

export type SoundCue = 'warning' | 'change'

/**
 * The sound for the step between two readings: a short one a minute before a
 * level ends, a long one when the next begins (or a break is over).
 */
export function soundCue(
  levels: TournamentLevel[],
  previousMs: number,
  currentMs: number,
): SoundCue | null {
  const before = positionAt(levels, previousMs)
  const after = positionAt(levels, currentMs)
  if (!before || !after) return null
  if (after.index > before.index) return 'change'
  if (after.index < before.index || after.isLast) return null
  return before.remainingMs > MINUTE &&
    after.remainingMs <= MINUTE &&
    after.level.duration_sec > 60
    ? 'warning'
    : null
}

export type Banner =
  | { kind: 'paused' }
  | { kind: 'break' }
  | { kind: 'breakSoon' }
  | { kind: 'nextHand'; level: TournamentLevel }
  | { kind: 'rebuyClosing' }
  | { kind: 'levelSoon'; level: TournamentLevel }

const NEXT_HAND_MS = 30_000

/** The one thing worth saying above the clock right now, or null. */
export function bannerFor(
  state: Pick<TournamentState, 'state' | 'levels' | 'rebuy_close_ms'>,
  position: ClockPosition,
): Banner | null {
  if (state.state === 'paused') return { kind: 'paused' }
  if (state.state !== 'running') return null
  if (position.isBreak) return { kind: 'break' }
  if (position.index > 0 && position.sinceStartMs < NEXT_HAND_MS) {
    return { kind: 'nextHand', level: position.level }
  }
  const levelEnd = startMs(state.levels, position.index + 1)
  if (state.rebuy_close_ms != null && state.rebuy_close_ms === levelEnd && !position.isLast) {
    return { kind: 'rebuyClosing' }
  }
  if (position.isLast || position.remainingMs > MINUTE || position.level.duration_sec <= 60) return null
  const next = state.levels[position.index + 1]
  return next.kind === 'break' ? { kind: 'breakSoon' } : { kind: 'levelSoon', level: next }
}
