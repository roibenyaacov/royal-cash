'use client'

import { useState } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { usePreflopChart } from '@/hooks/use-preflop-chart'
import { PageHeader } from '@/components/layout/page-header'
import { Loading } from '@/components/ui/loading'
import { PreflopInfo } from '@/components/tools/preflop-info'
import { PreflopLocked } from '@/components/tools/preflop-locked'
import { PreflopTable } from '@/components/tools/preflop-table'
import { PreflopTraining } from '@/components/tools/preflop-training'

/** `seat` is the live game the user sits in: undefined while checking, null for none. */
export function PreflopScreen({ seat }: { seat: { id: string; group_id: string } | null | undefined }) {
  const { t } = useLocale()
  const [chart, setChart] = usePreflopChart()
  const [training, setTraining] = useState(false)

  return (
    <>
      <PageHeader
        title={training && seat === null ? t.tools.preflopTraining : t.tools.preflop}
        start={
          seat === null ? (
            <button
              type="button"
              onClick={() => setTraining(!training)}
              className="min-h-9 rounded-full border border-accent/20 bg-accent/12 px-3.5 text-[15px] font-bold text-accent active:bg-accent/20"
            >
              {training ? t.tools.preflopEndTraining : t.tools.preflopTraining}
            </button>
          ) : undefined
        }
        action={seat === null ? <PreflopInfo chart={chart} onChart={setChart} /> : undefined}
      />
      <main className="flex-1 px-4 py-3 overflow-y-auto">
        {seat === undefined ? (
          <Loading />
        ) : seat ? (
          <PreflopLocked href={`/groups/${seat.group_id}/games/${seat.id}`} />
        ) : training ? (
          <PreflopTraining />
        ) : (
          <PreflopTable chart={chart} />
        )}
      </main>
    </>
  )
}
