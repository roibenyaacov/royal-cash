'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { getMyOpenSeat } from '@/lib/db/open-seat'
import type { Game } from '@/lib/domain/types'

const POLL_MS = 30_000
const GIVE_UP_MS = 4_000

/**
 * The live game the user is sitting in: undefined until the first answer,
 * null when there is none. Checked again every 30 seconds and when the app
 * comes back to the front. A first check that fails or hangs counts as none,
 * so the tool still opens with no connection; a later one changes nothing.
 */
export function useOpenSeat(): Game | null | undefined {
  const [game, setGame] = useState<Game | null | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    const settle = () => {
      if (!cancelled) setGame((g) => (g === undefined ? null : g))
    }
    const check = () => {
      if (document.visibilityState !== 'visible') return
      getMyOpenSeat(createClient())
        .then((g) => {
          if (!cancelled) setGame(g)
        })
        .catch(settle)
    }
    check()
    const giveUp = setTimeout(settle, GIVE_UP_MS)
    const timer = setInterval(check, POLL_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      cancelled = true
      clearTimeout(giveUp)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  return game
}
