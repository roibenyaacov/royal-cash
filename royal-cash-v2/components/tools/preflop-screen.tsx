'use client'

import { useState } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { usePreflopChart } from '@/hooks/use-preflop-chart'
import { PageHeader } from '@/components/layout/page-header'
import { PreflopInfo } from '@/components/tools/preflop-info'
import { PreflopTable } from '@/components/tools/preflop-table'
import { PreflopTraining } from '@/components/tools/preflop-training'

export function PreflopScreen() {
  const { t } = useLocale()
  const [chart, setChart] = usePreflopChart()
  const [training, setTraining] = useState(false)

  return (
    <>
      <PageHeader
        title={training ? t.tools.preflopTraining : t.tools.preflop}
        start={
          <button
            type="button"
            onClick={() => setTraining(!training)}
            className="min-h-9 rounded-full border border-accent/20 bg-accent/12 px-3.5 text-[15px] font-bold text-accent active:bg-accent/20"
          >
            {training ? t.tools.preflopEndTraining : t.tools.preflopTraining}
          </button>
        }
        action={<PreflopInfo chart={chart} onChart={setChart} />}
      />
      <main className="flex-1 px-4 py-3 overflow-y-auto">
        {training ? <PreflopTraining /> : <PreflopTable chart={chart} />}
      </main>
    </>
  )
}
