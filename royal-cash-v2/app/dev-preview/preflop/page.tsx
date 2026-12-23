import { notFound } from 'next/navigation'
import { BottomNav } from '@/components/layout/bottom-nav'
import { PageHeader } from '@/components/layout/page-header'
import { PreflopInfo } from '@/components/tools/preflop-info'
import { PreflopLocked } from '@/components/tools/preflop-locked'
import { PreflopTable } from '@/components/tools/preflop-table'
import { he } from '@/lib/i18n/he'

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
      <PageHeader title={he.tools.preflop} action={<PreflopInfo />} />
      <main className="flex-1 px-4 py-3">
        {locked ? <PreflopLocked href="/groups" /> : <PreflopTable />}
      </main>
      <BottomNav />
    </div>
  )
}
