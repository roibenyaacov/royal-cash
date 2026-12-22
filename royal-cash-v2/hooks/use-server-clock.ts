'use client'

import { useCallback, useEffect, useState } from 'react'
import { elapsedAt, nextOffset } from '@/lib/tournament/clock'

type Reading = { elapsed_ms: number; server_now_ms: number; running: boolean }

// How far this device's clock is from the server's. One for the whole app: the
// home card, the floating button and the clock itself all ask the same server.
let offset: number | null = null
/** A page's first state is allowed to be this old before it is trusted over the device. */
const PAGE_AGE_MS = 5 * 60_000

/**
 * The server's clock, kept from its answers, and a tick on every second the
 * countdown changes. The phone's own clock may be wrong: only how much time
 * passes is taken from it, never what the time is.
 */
export function useServerClock(reading: Reading | null) {
  // Null until mounted: the server that renders the page has another "now".
  const [now, setNow] = useState<number | null>(null)

  const serverNow = useCallback(() => Date.now() + (offset ?? 0), [])

  /** Call with every answer, and when its request left. */
  const sync = useCallback((sentAt: number, serverNowMs: number) => {
    offset = nextOffset(offset, sentAt, Date.now(), serverNowMs)
    setNow(Date.now() + offset)
  }, [])

  // Until the first answer is measured from here: the device's clock, unless
  // it is plainly wrong.
  const first = reading?.server_now_ms ?? null
  useEffect(() => {
    if (first == null) return
    if (offset == null && Math.abs(first - Date.now()) > PAGE_AGE_MS) offset = first - Date.now()
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(serverNow())
  }, [first, serverNow])

  useEffect(() => {
    if (!reading) return
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      const at = serverNow()
      setNow(at)
      // Wake just after the countdown's next whole second.
      const into = reading.running ? elapsedAt(reading, at) % 1000 : at % 1000
      timer = setTimeout(tick, 1000 - into + 15)
    }
    tick()
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      clearTimeout(timer)
      tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [reading, serverNow])

  const elapsedMs = reading ? (now == null ? reading.elapsed_ms : elapsedAt(reading, now)) : 0
  return { now, elapsedMs, serverNow, sync }
}
