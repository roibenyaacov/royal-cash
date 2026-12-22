'use client'

import type { ReactNode } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import type { SettlementTransfer } from '@/lib/calculations/settlement'
import type { Currency } from '@/lib/domain/types'
import { PlayerAvatar } from '@/components/games/player-avatar'
import { money } from '@/components/home/home-bits'
import { cardClass, cash, ltr, SectionHead } from './bits'
import type { TourPlayer } from './tour-player'

export const netTone = (n: number) => (n > 0 ? 'text-positive' : n < 0 ? 'text-negative' : 'text-text-secondary')

/** "+₪300", "−₪100", "₪0" */
export const useSigned = (currency: Currency) => {
  const { t } = useLocale()
  return (n: number) => ltr(money(n, t.currency[currency] ?? '₪', true))
}

/** Rows of players with numbers beside them, and a total that comes to zero. */
export function ResultTable({
  columns,
  head,
  rows,
  total,
  faces = true,
}: {
  /** Tailwind grid-template-columns class. */
  columns: string
  head: string[]
  rows: { id: string; place?: number; person?: TourPlayer; cells: { text: string; className?: string }[] }[]
  total: string[]
  /** Off where the numbers leave no room beside the name. */
  faces?: boolean
}) {
  const { t } = useLocale()
  const line = `grid ${columns} items-center gap-1 px-3 tabular-nums`
  return (
    <div role="table" className={cardClass}>
      <div role="row" className={`${line} min-h-11 text-sm font-semibold text-text-secondary`}>
        {head.map((h, i) => (
          <span key={h} role="columnheader" className={i ? 'text-center' : ''}>
            {h}
          </span>
        ))}
      </div>
      {rows.map((r) => (
        <div key={r.id} role="row" className={`${line} min-h-[52px] text-[15px]`}>
          <span role="cell" className="flex items-center gap-2 min-w-0">
            {r.place != null && <span className="w-4 shrink-0 text-text-secondary">{r.place}</span>}
            {faces && (
              <PlayerAvatar
                playerId={r.person?.avatarSeed ?? r.id}
                imageUrl={r.person?.imageUrl}
                name={r.person?.name}
                size={28}
              />
            )}
            <span className="truncate font-semibold text-base">{r.person?.name ?? ''}</span>
          </span>
          {r.cells.map((c, i) => (
            <span key={i} role="cell" className={`text-center whitespace-nowrap ${c.className ?? ''}`}>
              {c.text}
            </span>
          ))}
        </div>
      ))}
      <div role="row" className={`${line} min-h-[52px] text-[15px] font-semibold !border-t-[#5a5a5a]`}>
        <span role="cell" className="whitespace-nowrap">{t.tour.total}</span>
        {total.map((x, i) => (
          <span key={i} role="cell" className="text-center whitespace-nowrap">
            {x}
          </span>
        ))}
      </div>
    </div>
  )
}

export function Transfers({
  transfers,
  people,
  currency,
}: {
  transfers: SettlementTransfer[]
  people: Map<string, TourPlayer>
  currency: Currency
}) {
  const { t, locale } = useLocale()
  // As in the WhatsApp text: "ל" joins a Hebrew name, and needs a hyphen before any other.
  const joint = (name: string) => (locale === 'he' && !/^[֐-׿]/.test(name) ? '-' : '')
  return (
    <Section title={t.tour.transfers}>
      {transfers.length === 0 ? (
        <p className="text-base text-text-secondary">{t.tour.noTransfers}</p>
      ) : (
        <div className={cardClass}>
          {transfers.map((x) => (
            <div key={`${x.from}${x.to}`} className="min-h-[52px] px-4 flex items-center justify-between gap-3 text-base">
              <span className="min-w-0 break-words">
                <b className="font-semibold">
                  <bdi>{people.get(x.from)?.name ?? ''}</bdi>
                </b>{' '}
                <span className="text-text-secondary">{t.tour.paysTo}{joint(people.get(x.to)?.name ?? '')}</span>
                <b className="font-semibold">
                  <bdi>{people.get(x.to)?.name ?? ''}</bdi>
                </b>
              </span>
              <span className="text-lg font-bold tabular-nums text-accent">{cash(x.amount, t, currency)}</span>
            </div>
          ))}
        </div>
      )}
    </Section>
  )
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <SectionHead title={title} />
      {children}
    </section>
  )
}
