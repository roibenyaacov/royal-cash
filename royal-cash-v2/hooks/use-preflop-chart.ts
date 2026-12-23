'use client'

import { useSyncExternalStore } from 'react'

const KEY = 'rc_preflop_chart'
const listeners = new Set<() => void>()
// Kept here as well, so the switch still works when storage is blocked.
let current: boolean | null = null

function read(): boolean {
  if (current === null) {
    try {
      current = localStorage.getItem(KEY) === '1'
    } catch {
      current = false
    }
  }
  return current
}

function set(on: boolean) {
  current = on
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    // Remembered until the app closes.
  }
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Whether this device shows the full chart in place of the rank buttons. */
export function usePreflopChart(): [boolean, (on: boolean) => void] {
  return [useSyncExternalStore(subscribe, read, () => false), set]
}
