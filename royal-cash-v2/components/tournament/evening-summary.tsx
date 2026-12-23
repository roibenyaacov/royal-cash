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
import { PlayerAvatar } from '@/components/games/player-avatar'
import { CashIcon, TrophyIcon } from '@/components/home/home-bits'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { ChevronForward } from '@/components/ui/chevron'
import { cardClass, cash, Icon, ltr } from './bits'
import { BackToEvening } from './evening-card'
import { netTone, Section, Transfers, useSigned } from './result-bits'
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
  tournament: Pick<TournamentState, 'name' | 'players' | 'prizes' | 'buy_in' | 'deal'> | null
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
  open: stillOpen,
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
  /** Names of the evening's games that are not closed yet. */
  open: string[]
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

  /** Closed on this screen a moment ago: it stays, and says so. */
  const [done, setDone] = useState(false)
  const saved = done || parts.every((p) => p.saved)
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
  const [open, setOpen] = useState<string | null>(null)
  const line = (inText: string, paid: number, outText: string, got: number) =>
    `${fill(inText, { n: cash(paid, t, currency) })} · ${fill(outText, { n: cash(got, t, currency) })}`
  /** Where a player's number comes from: only what they took part in. */
  const details = (r: EveningRow) => {
    const fronted = expenses.filter((e) => e.paid_by_player_id === r.playerId).reduce((s, e) => s + e.amount, 0)
    // What they paid less what they got back is their own part of it.
    const share = fronted - r.expenses
    return [
      ...(r.cash != null
        ? [{ key: 'cash', icon: <CashIcon className="w-5 h-5 text-positive" />, name: t.tour.cashShort, text: line(t.tour.putIn, r.cashMoney.paid, t.tour.tookOut, r.cashMoney.got), net: r.cash }]
        : []),
      ...(r.tournament != null
        ? [{ key: 'tournament', icon: <TrophyIcon className="w-5 h-5 text-accent" />, name: t.tour.tournamentShort, text: line(t.tour.putIn, r.tournamentMoney.paid, t.tour.wonPrize, r.tournamentMoney.got), net: r.tournament }]
        : []),
      ...(fronted > 0 || share > 0
        ? [{ key: 'expenses', icon: <Icon name="cup" className="w-5 h-5 text-text-secondary" />, name: t.tour.expensesShort, text: line(t.tour.fronted, fronted, t.tour.ownShare, share), net: r.expenses }]
        : []),
    ]
  }

  const text = () =>
    eveningText({
      groupName,
      date: `${weekday(day, locale)} ${dayMonth(day)}`,
      currency,
      updated,
      tournaments: parts.flatMap((p) => (p.tournament ? [p.tournament] : [])),
      rows,
      transfers,
      names: new Map(players.map((p) => [p.id, p.name])),
      locale,
    })
  async function save(): Promise<boolean> {
    setBusy(true)
    setError('')
    try {
      for (const p of parts) {
        if (p.saved || (await finalizeGameAction(p.id, groupId)) === 'saved') continue
        // A table opened meanwhile: the page comes back saying which.
        setBusy(false)
        router.refresh()
        return false
      }
      setDone(true)
      setBusy(false)
      window.scrollTo(0, 0)
      router.refresh()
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
              <CashIcon className="w-[18px] h-[18px] text-positive" />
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

        {(done || stillOpen.length > 0) && (
          <div
            role="status"
            className={`-my-1.5 min-h-12 px-4 rounded-xl border flex items-center gap-2 text-base font-semibold ${
              done ? 'bg-positive/10 border-positive/30 text-positive' : 'bg-surface-elevated border-border'
            }`}
          >
            <Icon name={done ? 'check' : 'clock'} className="w-[18px] h-[18px]" />
            {done ? t.tour.eveningClosed : fill(t.tour.stillOpen, { name: stillOpen.join(', ') })}
          </div>
        )}

        {updated && !saved && (
          <div role="status" className="-my-1.5 min-h-12 px-4 rounded-xl bg-surface-elevated border border-border flex items-center gap-2 text-base font-semibold">
            <Icon name="check" className="w-[18px] h-[18px]" />
            {t.tour.eveningReplaces}
          </div>
        )}

        <Transfers transfers={transfers} people={people} currency={currency} />

        <Section title={t.tour.eveningNet}>
          <div className={cardClass}>
            {rows.map((r) => {
              const p = people.get(r.playerId)
              const on = open === r.playerId
              return (
                <div key={r.playerId}>
                  <button
                    type="button"
                    aria-expanded={on}
                    onClick={() => setOpen(on ? null : r.playerId)}
                    className="w-full min-h-[56px] px-4 flex items-center gap-3 text-start active:bg-surface-elevated/60"
                  >
                    <PlayerAvatar playerId={p?.avatarSeed ?? r.playerId} imageUrl={p?.imageUrl} name={p?.name} size={34} />
                    <span className="flex-1 min-w-0 truncate text-base font-semibold">{p?.name ?? ''}</span>
                    <span className={`text-lg font-bold tabular-nums ${netTone(r.net)}`}>{signed(r.net)}</span>
                    <ChevronForward className={`transition-transform ${on ? 'rotate-90' : '-rotate-90'}`} />
                  </button>
                  {on && (
                    <div className="home-reveal px-4 pb-3 flex flex-col gap-1">
                      {details(r).map((d) => (
                        <div key={d.key} className="min-h-12 px-3 rounded-[10px] bg-bg flex items-center gap-3">
                          {d.icon}
                          <span className="flex-1 min-w-0">
                            <span className="block text-[15px] font-semibold leading-5">{d.name}</span>
                            <span className="block text-sm text-text-secondary tabular-nums">{d.text}</span>
                          </span>
                          <span className={`text-base font-bold tabular-nums ${netTone(d.net)}`}>{signed(d.net)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </Section>

        <Section title={t.tour.eveningGames}>
          <div className={cardClass}>
            {inOrder.map((p) => (
              <Link
                key={p.id}
                href={`/groups/${groupId}/games/${p.id}/results?own=1`}
                className="min-h-[68px] px-4 py-3 flex items-center gap-3.5 active:bg-surface-elevated/60"
              >
                <Badge cash={!p.tournament}>
                  {p.tournament ? <TrophyIcon className="w-5 h-5" /> : <CashIcon className="w-5 h-5" />}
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
        </Section>

        <div className="flex flex-col gap-2">
          {error && (
            <p role="alert" className="text-[15px] text-negative text-center">
              {error}
            </p>
          )}
          {saved ? (
            <>
              <Button fullWidth size="lg" className={tall} onClick={() => void shareToGroup(text(), t.tour.evening)}>
                {t.tour.share}
              </Button>
              {done && (
                <Button variant="secondary" fullWidth size="lg" className={tall} onClick={() => router.push('/groups')}>
                  {t.tour.toHome}
                </Button>
              )}
            </>
          ) : stillOpen.length > 0 ? (
            <BackToEvening groupId={groupId} plain />
          ) : (
            <>
              <Button fullWidth size="lg" className={tall} disabled={busy} onClick={() => void saveAndShare(text(), t.tour.evening, save)}>
                {busy ? t.tour.saving : t.tour.closeEveningShare}
              </Button>
              <Button variant="secondary" fullWidth size="lg" className={tall} disabled={busy} onClick={() => void save()}>
                {t.tour.closeEveningOnly}
              </Button>
            </>
          )}
        </div>
      </main>
    </>
  )
}

const Badge = ({ cash = false, children }: { cash?: boolean; children: React.ReactNode }) => (
  <span
    className={`w-11 h-11 shrink-0 rounded-[10px] flex items-center justify-center ${
      cash ? 'bg-positive/12 text-positive' : 'bg-accent/12 text-accent'
    }`}
  >
    {children}
  </span>
)
