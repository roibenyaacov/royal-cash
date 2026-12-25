'use client'

import { useEffect, useState } from 'react'

type Kept = { renderId: string; value: unknown }
let kept: Kept | null = null

/**
 * Going back to the table shows the page as the router kept it, with the
 * numbers it was first opened with: buy-ins added since are missing until
 * the next refresh. The table's latest state is kept here, and used in place
 * of a page that was already on screen once.
 *
 * `renderId` is new in every server render, so a page that is really new
 * always wins over what was kept. `again` says the page is such a copy, and
 * should also be refreshed.
 */
export function useKeptTable<T>(renderId: string): { initial: T | null; again: boolean; keep: (value: T) => void } {
  const [found] = useState(() => (kept?.renderId === renderId ? (kept as { value: T }) : null))
  return {
    initial: found?.value ?? null,
    again: found !== null,
    keep: (value) => {
      kept = { renderId, value }
    },
  }
}

/** Remembers `value` whenever it changes. */
export function useKeep<T>(keep: (value: T) => void, value: T) {
  useEffect(() => keep(value))
}
