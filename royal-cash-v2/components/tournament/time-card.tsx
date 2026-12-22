'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { formatDuration, formatHour } from '@/lib/tournament/clock'
import { GoldCard, ltr } from './bits'

export type Stretch = {
  tone: 'tournament' | 'cash' | 'break' | 'pause' | 'idle'
  from: number
  to: number
}

const TONES: Record<Stretch['tone'], string> = {
  tournament: 'bg-accent',
  cash: 'bg-positive',
  break: 'bg-[#6b6b6b]',
  pause: 'bg-bg',
  idle: 'bg-border',
}

/** The gold card results open with: when it was, how long, and what it came to. */
export function TimeCard({
  title,
  day,
  start,
  end,
  lanes,
  legend,
  facts,
}: {
  title: string
  day: string
  start: number
  end: number
  /** Usually one line; two when games ran side by side. */
  lanes: Stretch[][]
  legend: { icon: ReactNode; text: string }[]
  facts: { label: string; value: string; gold?: boolean }[]
}) {
  const { t } = useLocale()
  // Hours are the phone's own, and the server does not know its time zone.
  const [here, setHere] = useState(false)
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setHere(true), [])
  const span = Math.max(1, end - start)
  const at = (ms: number) => `${(Math.min(Math.max(ms - start, 0), span) / span) * 100}%`

  return (
    <GoldCard>
      <h2 className="text-center text-[26px] leading-8 font-bold break-words">{title}</h2>
      {day && <p className="text-center text-lg font-semibold text-accent tabular-nums min-h-7">{here && day}</p>}
      <div className="flex items-baseline justify-between mt-3 tabular-nums min-h-8">
        <span className="text-2xl font-bold">{here && formatHour(start)}</span>
        <span className="text-base font-semibold text-accent">
          {ltr(formatDuration(Math.round(span / 60_000)))} {t.tour.hours}
        </span>
        <span className="text-2xl font-bold">{here && formatHour(end)}</span>
      </div>
      <div className="flex flex-col gap-1 mt-2" aria-hidden>
        {lanes.map((lane, i) => (
          <div key={i} className="relative h-2.5 rounded-full bg-border overflow-hidden">
            {lane.map((s, j) => (
              <span
                key={j}
                className={`absolute inset-y-0 ${TONES[s.tone]} ${s.tone === 'pause' ? 'min-w-1' : ''}`}
                style={{ insetInlineStart: at(s.from), width: `${((Math.min(s.to, end) - Math.max(s.from, start)) / span) * 100}%` }}
              />
            ))}
          </div>
        ))}
      </div>
      {legend.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 mt-3 text-[15px] tabular-nums">
          {legend.map((l, i) => (
            <span key={i} className="flex items-center gap-1.5">
              {l.icon}
              {l.text}
            </span>
          ))}
        </div>
      )}
      <div className="grid grid-cols-3 mt-4 pt-3.5 border-t border-border divide-x divide-border">
        {facts.map((f) => (
          <div key={f.label} className="flex flex-col items-center">
            <span className={`text-[22px] leading-7 font-bold tabular-nums ${f.gold ? 'text-accent' : ''}`}>{f.value}</span>
            <span className="text-[15px] text-text-secondary">{f.label}</span>
          </div>
        ))}
      </div>
    </GoldCard>
  )
}
