'use client'

import type { ReactNode } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { fill } from '@/lib/i18n/fill'
import type { SettlementTransfer } from '@/lib/calculations/settlement'
import type { Expense } from '@/lib/domain/types'
import { dayMonth } from '@/lib/tournament/setup'
import { placeRows, stopMinutes, stops } from '@/lib/tournament/results'
import type { TournamentEvent, TournamentState } from '@/lib/tournament/types'
import { PlayerAvatar } from '@/components/games/player-avatar'
import { TrophyIcon } from '@/components/home/home-bits'
import { ChevronForward } from '@/components/ui/chevron'
import { cardClass, cash, DashedButton, Icon, ltr } from './bits'
import { Podium } from './podium'
import { netTone, ResultTable, Section, Transfers, useSigned } from './result-bits'
import { TimeCard } from './time-card'
import type { TourPlayer } from './tour-player'

/** How it ended: the evening's hours, the podium or the split, every place, and who pays whom. */
export function TournamentResults({
  state,
  events,
  people,
  expenses,
  transfers,
  onExpense,
  onAddExpense,
  children,
}: {
  state: TournamentState
  events: TournamentEvent[]
  people: Map<string, TourPlayer>
  expenses: Expense[]
  /** Null when the evening's own summary has them. */
  transfers: SettlementTransfer[] | null
  /** Without these the expenses can only be read. */
  onExpense?: (id: string) => void
  onAddExpense?: () => void
  /** The buttons. */
  children: ReactNode
}) {
  const { t } = useLocale()
  const signed = useSigned(state.currency)
  const rows = placeRows(state)
  const start = Date.parse(state.started_at ?? '')
  const end = Date.parse(state.finished_at ?? '')
  const stretches = stops(state, events)
  const legend = (['break', 'pause'] as const).flatMap((kind) => {
    const n = stopMinutes(stretches, kind)
    return n > 0
      ? [{
          icon: <Icon name={kind === 'break' ? 'cup' : 'pause'} className="w-4 h-4 text-text-secondary" />,
          text: fill(kind === 'break' ? t.tour.minutesBreak : t.tour.minutesPause, { n: ltr(n) }),
        }]
      : []
  })
  const day = dayMonth(new Date(start))

  return (
    <main className="flex-1 px-4 pt-4 pb-6 flex flex-col gap-6">
      <TimeCard
        title={state.name}
        // The name usually has the date in it already.
        day={state.name.includes(day) ? '' : day}
        start={start}
        end={end}
        lanes={[
          [
            { tone: 'tournament', from: start, to: end },
            // Pauses are drawn over the break they happened in.
            ...stretches.filter((s) => s.kind === 'break').map((s) => ({ tone: 'break' as const, from: s.from, to: s.to })),
            ...stretches
              .filter((s) => s.kind === 'pause' && s.to - s.from >= 30_000)
              .map((s) => ({ tone: 'pause' as const, from: s.from, to: s.to })),
          ],
        ]}
        legend={legend}
        facts={[
          { label: t.tour.players, value: ltr(rows.length) },
          { label: t.tour.entries, value: ltr(state.entries) },
          { label: t.tour.pot, value: cash(state.pot, t, state.currency), gold: true },
        ]}
      />

      {state.deal ? (
        <Section title={t.tour.deal.split}>
          <div className="rounded-xl border border-accent/55 bg-surface overflow-hidden divide-y divide-border">
            {rows.slice(0, state.deal.prizes.length).map((r) => {
              const p = people.get(r.playerId)
              return (
                <div key={r.playerId} className="min-h-[68px] px-4 flex items-center gap-3">
                  <PlayerAvatar playerId={p?.avatarSeed ?? r.playerId} imageUrl={p?.imageUrl} name={p?.name} size={46} />
                  <span className="min-w-0 truncate text-[17px] font-semibold">{p?.name ?? ''}</span>
                  {r.place === 1 && <TrophyIcon className="w-5 h-5 shrink-0 text-accent" />}
                  <span className="flex-1 text-end text-xl font-bold tabular-nums text-accent">
                    {cash(r.prize, t, state.currency)}
                  </span>
                </div>
              )
            })}
          </div>
        </Section>
      ) : (
        <Podium
          prizes={state.prizes}
          places={Math.min(3, rows.length)}
          top={78}
          currency={state.currency}
          winners={rows.map((r) => people.get(r.playerId))}
        />
      )}

      <Section title={t.tour.allPlaces}>
        <ResultTable
          columns="grid-cols-[minmax(0,1fr)_52px_66px_72px]"
          head={[t.tour.player, t.tour.entries, t.tour.prize, t.tour.net]}
          rows={rows.map((r) => ({
            id: r.playerId,
            place: r.place,
            person: people.get(r.playerId),
            cells: [
              { text: ltr(r.entries) },
              { text: r.prize > 0 ? cash(r.prize, t, state.currency) : '–', className: r.prize > 0 ? '' : 'text-text-secondary' },
              { text: signed(r.net), className: `font-bold ${netTone(r.net)}` },
            ],
          }))}
          total={[
            ltr(state.entries),
            cash(rows.reduce((s, r) => s + r.prize, 0), t, state.currency),
            signed(rows.reduce((s, r) => s + r.net, 0)),
          ]}
        />
      </Section>

      {(expenses.length > 0 || onAddExpense) && (
        <Section title={t.tour.expenses}>
          {expenses.length > 0 && (
            <div className={cardClass}>
              {expenses.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  disabled={!onExpense}
                  onClick={() => onExpense?.(e.id)}
                  className="w-full min-h-[60px] px-4 flex items-center gap-3 text-start enabled:active:bg-surface-elevated/60"
                >
                  <span className="flex-1 min-w-0">
                    <span className="block truncate text-base">{e.description || t.tour.expenses}</span>
                    <span className="block text-[15px] text-text-secondary">
                      {fill(t.tour.paidBy, { name: people.get(e.paid_by_player_id)?.name ?? '' })}
                    </span>
                  </span>
                  <span className="text-lg font-bold tabular-nums">{cash(e.amount, t, state.currency)}</span>
                  {onExpense && <ChevronForward className="ltr:scale-x-[-1]" />}
                </button>
              ))}
            </div>
          )}
          {onAddExpense && <DashedButton onClick={onAddExpense}>{t.tour.addExpense}</DashedButton>}
        </Section>
      )}

      {transfers && <Transfers transfers={transfers} people={people} currency={state.currency} />}

      <div className="flex flex-col gap-2">{children}</div>
    </main>
  )
}
