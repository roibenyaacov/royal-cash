'use client'

import { PreflopScreen } from '@/components/tools/preflop-screen'
import { useOpenSeat } from '@/hooks/use-open-seat'

// A study tool: closed to anyone sitting in a live game, so it can't be used
// against the friends at the table.
export default function PreflopToolsPage() {
  return <PreflopScreen seat={useOpenSeat()} />
}
