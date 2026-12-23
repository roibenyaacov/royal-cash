import { notFound } from 'next/navigation'
import { BottomNav } from '@/components/layout/bottom-nav'
import { PreflopScreen } from '@/components/tools/preflop-screen'

// Development only: the preflop table without signing in. Never served in production.
export default function PreflopPreview() {
  if (process.env.NODE_ENV === 'production') notFound()
  return (
    <div className="flex flex-col min-h-dvh pb-[68px]">
      <PreflopScreen />
      <BottomNav />
    </div>
  )
}
