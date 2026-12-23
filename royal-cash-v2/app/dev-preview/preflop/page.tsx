import { notFound } from 'next/navigation'
import { BottomNav } from '@/components/layout/bottom-nav'
import { PreflopScreen } from '@/components/tools/preflop-screen'

// Development only: the preflop table without signing in. ?locked=1 shows what
// someone sitting in a live game sees. Never served in production.
export default async function PreflopPreview({
  searchParams,
}: {
  searchParams: Promise<{ locked?: string }>
}) {
  if (process.env.NODE_ENV === 'production') notFound()
  const { locked } = await searchParams
  return (
    <div className="flex flex-col min-h-dvh pb-[68px]">
      <PreflopScreen seat={locked ? { id: 'preview', group_id: 'preview' } : null} />
      <BottomNav />
    </div>
  )
}
