'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLocale } from '@/lib/i18n/locale-context'
import { fill } from '@/lib/i18n/fill'
import { finalizeGameAction } from '@/app/actions/games'
import { eveningText, expensesTotal, type EveningRow } from '@/lib/calculations/evening'
import type { SettlementTransfer } from '@/lib/calculations/settlement'
import type { Currency, Expense } from '@/lib/domain/types'
import { saveAndShare, shareToGroup } from '@/lib/native/save-and-share'
import { formatDuration, formatHour } from '@/lib/tournament/clock'
import { placeRows } from '@/lib/tournament/results'
import { dayMonth, weekday } from '@/lib/tournament/setup'
import type { TournamentState } from '@/lib/tournament/types'
import { CardsIcon, TrophyIcon } from '@/components/home/home-bits'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { ChevronForward } from '@/components/ui/chevron'
import { cardClass, cash, Icon, ltr } from './bits'
import { netTone, ResultTable, Section, Transfers, useSigned } from './result-bits'
import { TimeCard, type Stretch } from './time-card'
import type { TourPlayer } from './tour-player'

export type EveningPart = {
  id: string
  name: string
  start: number
  end: number
  players: number
  saved: boolean
  /** Null for a cash table. */
  tournament: Pick<TournamentState, 'name' | 'players' | 'prizes' | 'buy_in'> | null
}

/** Every game of one evening, and one list of who pays whom. */
export function EveningSummary({
  groupId,
  groupName,
  date,
  currency,
  parts,
  rows,
  transfers,
  expenses,
  players,
}: {
  groupId: string
  groupName: string
  /** YYYY-MM-DD */
  date: string
  currency: Currency
  parts: EveningPart[]
  rows: EveningRow[]
  transfers: SettlementTransfer[]
  expenses: Expense[]
  players: TourPlayer[]
}) {
  const { t, locale } = useLocale()
  const router = useRouter()
  const signed = useSigned(currency)
  const people = useMemo(() => new Map(players.map((p) => [p.id, p])), [players])
  const nameOf = (id: string) => people.get(id)?.name ?? ''
  const [here, setHere] = useState(false)
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setHere(true), [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const saved = parts.every((p) => p.saved)
  // An earlier game was already saved, so its own transfers may have been sent.
  const updated = parts.some((p) => p.saved)
  const [y, m, d] = date.split('-').map(Number)
  const day = new Date(y, m - 1, d)
  const start = Math.min(...parts.map((p) => p.start))
  const end = Math.max(...parts.map((p) => p.end))
  const tone = (p: EveningPart) => (p.tournament ? ('tournament' as const) : ('cash' as const))
  const stretch = (p: EveningPart): Stretch => ({ tone: tone(p), from: p.start, to: p.end })
  const inOrder = [...parts].sort((a, b) => a.start - b.start)
  // Games that ran side by side each get a line of their own.
  const lanes = inOrder.reduce<EveningPart[][]>((all, p) => {
    const free = all.find((lane) => lane.at(-1)!.end <= p.start)
    if (free) free.push(p)
    else all.push([p])
    return all
  }, [])
  const total = (pick: (r: EveningRow) => number | null) => signed(rows.reduce((s, r) => s + (pick(r) ?? 0), 0))
  const some = (kind: 'tournament' | 'cash') => rows.some((r) => r[kind] != null)
  const kinds = (['tournament', 'cash'] as const).filter(some)

  const text = () =>
    eveningText({
      groupName,
      date: `${weekday(day, 'he')} ${dayMonth(day)}`,
      currency,
      updated,
      tournaments: parts.flatMap((p) => (p.tournament ? [p.tournament] : [])),
      rows,
      transfers,
      names: new Map(players.map((p) => [p.id, p.name])),
    })
  async function save(): Promise<boolean> {
    setBusy(true)
    setError('')
    try {
      for (const p of parts) if (!p.saved) await finalizeGameAction(p.id, groupId)
      router.push(`/groups/${groupId}`)
      return true
    } catch (err) {
      console.error('Failed to save the evening:', err)
      setError(t.tour.errors.save_failed)
      setBusy(false)
      return false
    }
  }
  const tall = 'min-h-14 rounded-xl'

  return (
    <>
      <PageHeader title={t.tour.evening} showBack />
      <main className="flex-1 px-4 pt-4 pb-6 flex flex-col gap-6">
        <TimeCard
          title={groupName}
          day={`${weekday(day, locale)} ${dayMonth(day)}`}
          start={start}
          end={end}
          lanes={lanes.map((lane) => lane.map(stretch))}
          legend={inOrder.map((p) => ({
            icon: p.tournament ? (
              <TrophyIcon className="w-[18px] h-[18px] text-accent" />
            ) : (
              <CardsIcon className="w-[18px] h-[18px] text-positive" />
            ),
            text: fill(p.tournament ? t.tour.tournamentOf : t.tour.cashOf, {
              time: ltr(formatDuration(Math.round((p.end - p.start) / 60_000))),
            }),
          }))}
          facts={[
            { label: t.tour.games, value: ltr(parts.length) },
            { label: t.tour.players, value: ltr(rows.length) },
            { label: t.tour.expenses, value: cash(expensesTotal(expenses), t, currency) },
          ]}
        />

        {updated && !saved && (
          <div role="status" className="-my-1.5 min-h-12 px-4 rounded-xl bg-surface-elevated border border-border flex items-center gap-2 text-base font-semibold">
            <Icon name="check" className="w-[18px] h-[18px]" />
            {t.tour.eveningReplaces}
          </div>
        )}

        <div className={cardClass}>
          {inOrder.map((p) => (
            <Link
              key={p.id}
              href={`/groups/${groupId}/games/${p.id}/results?own=1`}
              className="min-h-[68px] px-4 py-3 flex items-center gap-3.5 active:bg-surface-elevated/60"
            >
              <Badge>
                {p.tournament ? <TrophyIcon className="w-5 h-5" /> : <CardsIcon className="w-5 h-5" />}
              </Badge>
              <span className="flex-1 min-w-0">
                <span className="block truncate text-base font-semibold">{p.name}</span>
                <span className="block text-[15px] text-text-secondary tabular-nums min-h-[22px]">
                  {p.tournament
                    ? placeRows(p.tournament)
                        .filter((r) => r.prize > 0)
                        .map((r) => `${nameOf(r.playerId)} ${cash(r.prize, t, currency)}`)
                        .join(' · ')
                    : here &&
                      `${fill(t.tour.playersN, { n: ltr(p.players) })} · ${ltr(`${formatHour(p.start)}–${formatHour(p.end)}`)}`}
                </span>
              </span>
              <ChevronForward className="ltr:scale-x-[-1]" />
            </Link>
          ))}
          {expenses.length > 0 && (
            <div className="min-h-[68px] px-4 py-3 flex items-center gap-3.5">
              <Badge>
                <Icon name="cup" />
              </Badge>
              <span className="flex-1 min-w-0">
                <span className="block text-base font-semibold">
                  {t.tour.expenses} {cash(expensesTotal(expenses), t, currency)}
                </span>
                {expenses.map((e) => (
                  <span key={e.id} className="block text-[15px] text-text-secondary">
                    {e.description} {cash(e.amount, t, currency)}, {fill(t.tour.paidBy, { name: nameOf(e.paid_by_player_id) })}
                  </span>
                ))}
              </span>
            </div>
          )}
        </div>

        <Section title={t.tour.eveningNet}>
          <ResultTable
            faces={kinds.length === 1}
            columns={kinds.length > 1 ? 'grid-cols-[minmax(0,1fr)_54px_54px_52px_60px]' : 'grid-cols-[minmax(0,1fr)_72px_72px_76px]'}
            head={[
              t.tour.player,
              ...kinds.map((k) => (k === 'cash' ? t.tour.cashShort : t.tour.tournamentShort)),
              t.tour.expensesShort,
              t.tour.eveningShort,
            ]}
            rows={rows.map((r) => ({
              id: r.playerId,
              person: people.get(r.playerId),
              cells: [
                ...kinds.map((k) => ({ text: r[k] == null ? '–' : signed(r[k]), className: 'text-text-secondary text-sm' })),
                { text: r.expenses === 0 ? '–' : signed(r.expenses), className: 'text-text-secondary text-sm' },
                { text: signed(r.net), className: `font-bold ${netTone(r.net)}` },
              ],
            }))}
            total={[...kinds.map((k) => total((r) => r[k])), total((r) => r.expenses), total((r) => r.net)]}
          />
        </Section>

        <Transfers transfers={transfers} people={people} currency={currency} />

        <div className="flex flex-col gap-2">
          {error && (
            <p role="alert" className="text-[15px] text-negative text-center">
              {error}
            </p>
          )}
          {saved ? (
            <Button fullWidth size="lg" className={tall} onClick={() => void shareToGroup(text(), t.tour.evening)}>
              {t.tour.share}
            </Button>
          ) : (
            <>
              <Button fullWidth size="lg" className={tall} disabled={busy} onClick={() => void saveAndShare(text(), t.tour.evening, save)}>
                {busy ? t.tour.saving : t.tour.saveAndShare}
              </Button>
              <Button variant="secondary" fullWidth size="lg" className={tall} disabled={busy} onClick={() => void save()}>
                {t.tour.saveOnly}
              </Button>
            </>
          )}
        </div>
      </main>
    </>
  )
}

const Badge = ({ children }: { children: React.ReactNode }) => (
  <span className="w-11 h-11 shrink-0 rounded-[10px] bg-accent/12 text-accent flex items-center justify-center">{children}</span>
)
