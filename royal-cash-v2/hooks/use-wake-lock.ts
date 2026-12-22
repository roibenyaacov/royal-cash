'use client'

import { useEffect } from 'react'

/** Keeps the screen on while `active`, where the device allows it. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let done = false
    const take = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock
        .request('screen')
        .then((l) => {
          if (done) void l.release()
          else lock = l
        })
        .catch(() => {})
    }
    take()
    // The lock is dropped whenever the page goes to the background.
    document.addEventListener('visibilitychange', take)
    return () => {
      done = true
      document.removeEventListener('visibilitychange', take)
      void lock?.release().catch(() => {})
    }
  }, [active])
}
