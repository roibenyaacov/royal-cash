'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

const shown = new Set<string>()

/**
 * Going back shows the page as it was kept in memory: without the table just
 * opened, or with the group picked before. `renderId` is new in every server
 * render, so one that was already on screen means the page is such a copy, and
 * it is rendered again.
 */
export function useFreshOnReturn(renderId: string) {
  const router = useRouter()
  useEffect(() => {
    if (shown.has(renderId)) router.refresh()
    shown.add(renderId)
  }, [renderId, router])
}
