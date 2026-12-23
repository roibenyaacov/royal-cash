'use client'

import { useLocale } from '@/lib/i18n/locale-context'
import { usePreflopChart } from '@/hooks/use-preflop-chart'
import { PageHeader } from '@/components/layout/page-header'
import { Loading } from '@/components/ui/loading'
import { PreflopInfo } from '@/components/tools/preflop-info'
import { PreflopLocked } from '@/components/tools/preflop-locked'
import { PreflopTable } from '@/components/tools/preflop-table'

/** `seat` is the live game the user sits in: undefined while checking, null for none. */
export function PreflopScreen({ seat }: { seat: { id: string; group_id: string } | null | undefined }) {
  const { t } = useLocale()
  const [chart, setChart] = usePreflopChart()

  return (
    <>
      <PageHeader
        title={t.tools.preflop}
        action={seat === null ? <PreflopInfo chart={chart} onChart={setChart} /> : undefined}
      />
      <main className="flex-1 px-4 py-3 overflow-y-auto">
        {seat === undefined ? (
          <Loading />
        ) : seat ? (
          <PreflopLocked href={`/groups/${seat.group_id}/games/${seat.id}`} />
        ) : (
          <PreflopTable chart={chart} />
        )}
      </main>
    </>
  )
}
