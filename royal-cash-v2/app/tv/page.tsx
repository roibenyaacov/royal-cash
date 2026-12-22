import type { Metadata } from 'next'
import { TvScreen } from '@/components/tournament/tv-screen'

export const metadata: Metadata = { title: 'TV', robots: { index: false } }

// Opened on a television, signed out. It shows a code until a phone in the
// group claims it, and from then on whatever tournament it was given.
export default function TvPage() {
  return <TvScreen />
}
