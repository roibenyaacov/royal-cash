'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import type { NightGame } from '@/lib/calculations/night'
import { getMyLiveGames } from '@/lib/db/tournaments'

const POLL_MS = 30_000

const keyOf = (ids: string[]) => [...ids].sort().join(',')
const mark = (id: string, closed: boolean, saved: boolean) => `${id} ${closed} ${saved}`

/**
 * Keeps the home honest about which tables are open: when someone else opens
 * or closes one, or closes the evening, the page is rendered again. Checks every 30 seconds and when
 * the app comes back to the front, with a small query.
 */
export function useLiveGamesWatch(liveIds: string[], evening: NightGame[] | null) {
  const router = useRouter()
  // An evening's own games, as ids and as they stood when the page was made.
  const nightIds = keyOf((evening ?? []).map((g) => g.id))
  const rendered = `${keyOf(liveIds)}|${keyOf((evening ?? []).map((g) => mark(g.id, g.stage === 'closed', g.saved)))}`
  const lastSeen = useRef(rendered)

  useEffect(() => {
    lastSeen.current = rendered
    let cancelled = false
    const check = () => {
      if (document.visibilityState !== 'visible') return
      const supabase = createClient()
      const readNight = async () => {
        if (!nightIds) return ''
        const { data, error } = await supabase
          .from('games')
          .select('id, status, finalized_at')
          .in('id', nightIds.split(','))
        if (error) throw error
        return keyOf(data.map((g) => mark(g.id, g.status === 'closed', !!g.finalized_at)))
      }
      Promise.all([getMyLiveGames(supabase), readNight()])
        .then(([games, night]) => {
          const seen = `${keyOf(games.map((g) => g.id))}|${night}`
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
  }, [rendered, nightIds, router])
}
