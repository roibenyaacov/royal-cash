'use client'

import type { SoundCue } from './clock'

// Two short tones made on the spot, so there is no file to load or miss.
// Browsers keep audio silent until the first touch, which unlockSound() is for.

const MUTE_KEY = 'rc_tournament_muted'
let context: AudioContext | null = null

export function unlockSound(): boolean {
  try {
    context ??= new AudioContext()
    if (context.state !== 'running') void context.resume().catch(() => {})
    return true
  } catch {
    return false
  }
}

export function isMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

export function setMuted(muted: boolean) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0')
  } catch {
    // Private mode: the choice lasts until the page is closed.
  }
}

function tone(ctx: AudioContext, at: number, seconds: number, frequency: number) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'triangle'
  osc.frequency.value = frequency
  gain.gain.setValueAtTime(0, at)
  gain.gain.linearRampToValueAtTime(0.7, at + 0.02)
  gain.gain.setValueAtTime(0.7, at + seconds * 0.6)
  gain.gain.exponentialRampToValueAtTime(0.001, at + seconds)
  osc.connect(gain).connect(ctx.destination)
  osc.start(at)
  osc.stop(at + seconds)
}

export function playCue(cue: SoundCue) {
  if (!context || context.state !== 'running') return
  const at = context.currentTime + 0.02
  if (cue === 'warning') {
    tone(context, at, 0.18, 880)
    tone(context, at + 0.24, 0.18, 880)
  } else {
    tone(context, at, 0.35, 659)
    tone(context, at + 0.35, 0.35, 784)
    tone(context, at + 0.7, 1.1, 1047)
  }
}
