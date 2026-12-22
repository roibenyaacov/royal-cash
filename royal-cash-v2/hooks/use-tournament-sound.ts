'use client'

import { useEffect, useRef, useState } from 'react'
import { soundCue } from '@/lib/tournament/clock'
import { isMuted, playCue, setMuted, unlockSound } from '@/lib/tournament/sound'
import type { TournamentState } from '@/lib/tournament/types'

type Source = Pick<TournamentState, 'levels' | 'version' | 'running'>

/** Longer than this between two readings means the page slept: stay quiet. */
const MAX_STEP_MS = 3_000

/** Plays the level sounds for a screen that is open on the clock. */
export function useTournamentSound(source: Source | null, elapsedMs: number, ready: boolean) {
  const [muted, setMutedState] = useState(false)
  const [unlocked, setUnlocked] = useState(false)
  const last = useRef<{ elapsedMs: number; version: number } | null>(null)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMutedState(isMuted())
    // Any touch will do; kept, since a phone can suspend audio again later.
    const unlock = () => setUnlocked(unlockSound())
    window.addEventListener('pointerup', unlock)
    window.addEventListener('keydown', unlock)
    return () => {
      window.removeEventListener('pointerup', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [])

  useEffect(() => {
    if (!source || !ready) return
    const before = last.current
    last.current = { elapsedMs, version: source.version }
    if (!before || !source.running || muted) return
    const cue = soundCue(source.levels, before.elapsedMs, elapsedMs)
    if (!cue) return
    const step = elapsedMs - before.elapsedMs
    // Someone moved to the next level: a long step, but a real change.
    if (step > MAX_STEP_MS && !(cue === 'change' && source.version !== before.version)) return
    playCue(cue)
  }, [source, elapsedMs, ready, muted])

  const toggle = () => {
    setMuted(!muted)
    setMutedState(!muted)
    unlockSound()
  }
  return { muted, unlocked, toggle }
}
