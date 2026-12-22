'use client'

import { useState } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { fill } from '@/lib/i18n/fill'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { formatHour } from '@/lib/tournament/clock'
import { levelNumbers, nextLevel } from '@/lib/tournament/structure'
import type { TournamentLevel } from '@/lib/tournament/types'
import { blindsOf, DashedButton, ltr } from './bits'

const MAX_LEVELS = 60

/** Every level with its hour. Tapping one offers to duplicate or delete it. */
export function LevelsSheet({
  open,
  onClose,
  levels,
  onChange,
  startsAt,
  lockedThrough = -1,
  doneLabel,
  onDone,
  busy = false,
  error = '',
}: {
  open: boolean
  onClose: () => void
  levels: TournamentLevel[]
  onChange: (levels: TournamentLevel[]) => void
  /** The hour each level begins. */
  startsAt: (levels: TournamentLevel[], index: number) => number | null
  /** Levels up to this one have begun and can't change. */
  lockedThrough?: number
  doneLabel: string
  onDone: () => void
  busy?: boolean
  error?: string
}) {
  const { t } = useLocale()
  const [picked, setPicked] = useState<number | null>(null)
  const numbers = levelNumbers(levels)
  const playLevels = numbers.filter((n) => n != null).length

  const edit = (next: TournamentLevel[]) => {
    setPicked(null)
    onChange(next)
  }
  const action =
    'flex-1 min-h-11 rounded-[10px] border border-border bg-surface-elevated text-[15px] active:brightness-90 disabled:opacity-40'

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t.tour.structure}
      action={
        <button
          type="button"
          onClick={onDone}
          disabled={busy}
          className="min-h-11 px-3 -my-2 text-base font-semibold text-accent active:opacity-70 disabled:opacity-50"
        >
          {busy ? t.common.loading : doneLabel}
        </button>
      }
    >
      {error && (
        <p role="alert" className="text-[15px] text-negative pb-3">
          {error}
        </p>
      )}
      <div className="-mx-4 border-y border-border divide-y divide-border">
        {levels.map((l, i) => {
          const at = startsAt(levels, i)
          const locked = i <= lockedThrough
          const isBreak = l.kind === 'break'
          return (
            <div key={i} className={isBreak ? 'bg-accent/8' : ''}>
              <button
                type="button"
                disabled={locked}
                aria-expanded={picked === i}
                onClick={() => setPicked(picked === i ? null : i)}
                className={`w-full min-h-12 px-4 flex items-center gap-3 text-start active:bg-surface-elevated/60 ${locked ? 'opacity-45' : ''}`}
              >
                <span className="w-7 text-[15px] text-text-secondary tabular-nums">{numbers[i] ?? ''}</span>
                <span className={`text-base font-semibold tabular-nums ${isBreak ? 'text-accent' : ''}`}>
                  {isBreak
                    ? fill(t.tour.breakOf, { n: ltr(Math.round(l.duration_sec / 60)) })
                    : blindsOf(l)}
                </span>
                <span className="ms-auto text-[15px] text-text-secondary tabular-nums">
                  {at != null && formatHour(at)}
                </span>
              </button>
              {picked === i && !locked && (
                <div className="home-reveal flex gap-2 px-4 pb-3">
                  {!isBreak && (
                    <button
                      type="button"
                      className={action}
                      disabled={levels.length >= MAX_LEVELS}
                      onClick={() => edit([...levels.slice(0, i + 1), { ...l }, ...levels.slice(i + 1)])}
                    >
                      {t.tour.duplicate}
                    </button>
                  )}
                  <button
                    type="button"
                    className={`${action} text-negative`}
                    disabled={!isBreak && playLevels <= 1}
                    onClick={() => edit(levels.filter((_, j) => j !== i))}
                  >
                    {t.tour.remove}
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>
      <div className="pt-4">
        {levels.length < MAX_LEVELS && (
          <DashedButton
            onClick={() => {
              const last = levels.findLast((l) => l.kind === 'level')
              if (last) edit([...levels, nextLevel(last)])
            }}
          >
            {t.tour.addLevels}
          </DashedButton>
        )}
      </div>
    </BottomSheet>
  )
}
