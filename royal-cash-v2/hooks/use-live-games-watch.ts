'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { getMyLiveGames } from '@/lib/db/tournaments'

const POLL_MS = 30_000

const keyOf = (ids: string[]) => [...ids].sort().join(',')

/**
 * Keeps the home honest about which tables are open: when someone else opens
 * or closes one, the page is rendered again. Checks every 30 seconds and when
 * the app comes back to the front, with one small query.
 */
export function useLiveGamesWatch(liveIds: string[]) {
  const router = useRouter()
  const rendered = keyOf(liveIds)
  const lastSeen = useRef(rendered)

  useEffect(() => {
    lastSeen.current = rendered
    let cancelled = false
    const check = () => {
      if (document.visibilityState !== 'visible') return
      getMyLiveGames(createClient())
        .then((games) => {
          const seen = keyOf(games.map((g) => g.id))
          if (cancelled || seen === lastSeen.current) return
          // Remembered even if the page renders the same list, so a table the
          // page leaves out can't cause a refresh on every check.
          lastSeen.current = seen
          router.refresh()
        })
        .catch(() => {})
    }
    const timer = setInterval(check, POLL_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      cancelled = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [rendered, router])
}
