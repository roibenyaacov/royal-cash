'use client'

import { t } from '@/lib/i18n/dictionary'
import { PageHeader } from '@/components/layout/page-header'
import { Loading } from '@/components/ui/loading'
import { PreflopInfo } from '@/components/tools/preflop-info'
import { PreflopLocked } from '@/components/tools/preflop-locked'
import { PreflopTable } from '@/components/tools/preflop-table'
import { useOpenSeat } from '@/hooks/use-open-seat'

export default function PreflopToolsPage() {
  // A study tool: closed to anyone sitting in a live game, so it can't be used
  // against the friends at the table.
  const seat = useOpenSeat()

  return (
    <>
      <PageHeader title={t.tools.preflop} action={<PreflopInfo />} />
      <main className="flex-1 px-4 py-3 overflow-y-auto">
        {seat === undefined ? (
          <Loading />
        ) : seat ? (
          <PreflopLocked href={`/groups/${seat.group_id}/games/${seat.id}`} />
        ) : (
          <PreflopTable />
        )}
      </main>
    </>
  )
}
