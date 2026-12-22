'use client'

import { useState } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { fill } from '@/lib/i18n/fill'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Button } from '@/components/ui/button'
import { cardClass, DashedButton, ltr, StepperRow } from './bits'

const STEP = 5

/** Percent for each paid place. Saved only when they add up to 100. */
export function PrizesSheet({
  onClose,
  percents,
  suggested,
  onSave,
}: {
  onClose: () => void
  /** Null = automatic, by the number of players. */
  percents: number[] | null
  suggested: number[]
  onSave: (percents: number[] | null) => void
}) {
  const { t } = useLocale()
  const [draft, setDraft] = useState(percents ?? suggested)
  const total = draft.reduce((a, b) => a + b, 0)

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={t.tour.prizes}
      action={
        <button
          type="button"
          onClick={() => onSave(null)}
          className="min-h-11 px-3 -my-2 text-base font-semibold text-accent active:opacity-70"
        >
          {t.tour.auto}
        </button>
      }
    >
      <div className="flex flex-col gap-3">
        <div className={cardClass}>
          {draft.map((p, i) => (
            <StepperRow
              key={i}
              label={fill(t.tour.place, { n: i + 1 })}
              value={ltr(`${p}%`)}
              less={t.tour.less}
              more={t.tour.more}
              canLess={p > STEP || (i > 0 && i === draft.length - 1)}
              canMore={p < 100}
              onStep={(d) => {
                const next = p + d * STEP
                setDraft(next <= 0 ? draft.slice(0, -1) : draft.map((x, j) => (j === i ? next : x)))
              }}
            />
          ))}
        </div>
        {draft.length < 9 && (
          <DashedButton onClick={() => setDraft([...draft, STEP])}>{t.tour.addPlace}</DashedButton>
        )}
        <div className="flex justify-between px-4 text-lg font-bold tabular-nums">
          <span>{t.tour.total}</span>
          <span className={total === 100 ? 'text-positive' : 'text-warning'}>{ltr(`${total}%`)}</span>
        </div>
        <Button fullWidth size="lg" disabled={total !== 100} onClick={() => onSave(draft)}>
          {t.tour.save}
        </Button>
      </div>
    </BottomSheet>
  )
}
