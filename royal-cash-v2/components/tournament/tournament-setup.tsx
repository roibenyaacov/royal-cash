'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale } from '@/lib/i18n/locale-context'
import { fill } from '@/lib/i18n/fill'
import { createClient } from '@/lib/supabase/client'
import { createTournament, TournamentError } from '@/lib/db/tournaments'
import { PageHeader } from '@/components/layout/page-header'
import { PlayerAvatar } from '@/components/games/player-avatar'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Button } from '@/components/ui/button'
import { ChevronForward } from '@/components/ui/chevron'
import {
  autoPercents,
  BREAK_MINUTES,
  buildLevels,
  DEFAULT_REBUY_LEVEL,
  estimateMinutes,
  expectedChips,
  levelNumbers,
  MAX_BREAKS,
  PACES,
  rebuyCloseMs,
  STACKS,
  startMs,
  type Pace,
} from '@/lib/tournament/structure'
import { formatDuration, formatHour } from '@/lib/tournament/clock'
import {
  addDays,
  atMinutes,
  dayMonth,
  daysUntil,
  defaultTournamentName,
  sameDay,
  stepBuyIn,
  weekday,
} from '@/lib/tournament/setup'
import type { TournamentLevel } from '@/lib/tournament/types'
import {
  ActionBar,
  blindsOf,
  cardClass,
  cash,
  DashedButton,
  errorText,
  Fact,
  GoldCard,
  Icon,
  ltr,
  SectionHead,
  StepperRow,
  thousands,
} from './bits'
import type { TourPlayer } from './tour-player'
import { LevelsSheet } from './levels-sheet'
import { NewPlayerSheet } from './new-player-sheet'
import { PrizesSheet } from './prizes-sheet'

const LAST_SLOT = 23 * 60 + 30
const DEFAULT_SLOT = 21 * 60

/** The first half hour still ahead of `now`, in minutes after midnight. */
const nextSlot = (now: Date) => (Math.floor((now.getHours() * 60 + now.getMinutes()) / 30) + 1) * 30

export function TournamentSetup({
  groupId,
  initialPlayers,
  initialSelected,
  defaultBuyIn,
  takenNames,
}: {
  groupId: string
  initialPlayers: TourPlayer[]
  initialSelected: string[]
  defaultBuyIn: number
  takenNames: string[]
}) {
  const { t, locale } = useLocale()
  const router = useRouter()

  // Every hour on this page follows the viewer's clock, so it waits for mount.
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(new Date())
    const timer = setInterval(() => setNow(new Date()), 15_000)
    return () => clearInterval(timer)
  }, [])

  const [typedName, setTypedName] = useState<string | null>(null)
  const [later, setLater] = useState(false)
  const [day, setDay] = useState<Date | null>(null)
  const [slot, setSlot] = useState(DEFAULT_SLOT)
  const [players, setPlayers] = useState(initialPlayers)
  const [selected, setSelected] = useState(() => new Set(initialSelected))
  const [buyIn, setBuyIn] = useState(defaultBuyIn)
  const [breaks, setBreaks] = useState(1)
  const [breakMinutes, setBreakMinutes] = useState<number>(10)
  const [pace, setPace] = useState<Pace>('regular')
  const [stackChoice, setStackChoice] = useState<number | null>(null)
  const [editedLevels, setEditedLevels] = useState<TournamentLevel[] | null>(null)
  const [rebuyLevel, setRebuyLevel] = useState<number | null>(DEFAULT_REBUY_LEVEL)
  const [percents, setPercents] = useState<number[] | null>(null)

  const [stackOpen, setStackOpen] = useState(false)
  const [sheet, setSheet] = useState<'player' | 'rebuy' | 'prizes' | 'levels' | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  // One id for the whole form: tapping again after a lost answer opens the
  // same tournament, not a second one.
  const commandId = useRef<string | null>(null)
  const dateInput = useRef<HTMLInputElement>(null)

  const minutes = PACES[pace].minutes
  const stack = stackChoice ?? PACES[pace].stack
  const levels = editedLevels ?? buildLevels(stack, minutes, breaks, breakMinutes)
  const playLevels = levels.filter((l) => l.kind === 'level').length
  const rebuyUntil = rebuyLevel == null ? null : Math.min(rebuyLevel, playLevels)
  const firstDay = now && addDays(now, nextSlot(now) > LAST_SLOT ? 1 : 0)
  const startsAt = !now ? null : later && day ? atMinutes(day, slot).getTime() : now.getTime()
  const at = (ms: number) => (startsAt == null ? '' : formatHour(startsAt + ms))
  const count = selected.size
  const estimate = estimateMinutes(levels, expectedChips(Math.max(2, count), 0, stack, rebuyUntil != null))
  const paid = (percents ?? autoPercents(count)).slice(0, Math.max(1, count))

  const nameDay = (later && day) || now
  const name =
    typedName ?? (nameDay ? defaultTournamentName(nameDay, locale, t.tour.title, takenNames) : '')

  function pickDay(next: Date) {
    if (!now) return
    setDay(next)
    if (sameDay(next, now)) setSlot((s) => Math.max(s, nextSlot(now)))
  }

  function chooseLater() {
    if (!now) return
    setLater(true)
    if (!day) setDay(addDays(now, nextSlot(now) > DEFAULT_SLOT ? 1 : 0))
  }

  const dayName = (d: Date) =>
    now && daysUntil(d, now) === 0
      ? t.tour.today
      : now && daysUntil(d, now) < 7
        ? weekday(d, locale)
        : dayMonth(d)

  async function open() {
    if (!now || !name.trim() || saving) return
    setSaving(true)
    setError('')
    commandId.current ??= crypto.randomUUID()
    try {
      const created = await createTournament(
        createClient(),
        groupId,
        commandId.current,
        {
          name: name.trim(),
          buy_in: buyIn,
          starting_stack: stack,
          levels,
          rebuy_until_level: rebuyUntil,
          payout_percents: percents,
          scheduled_at: later && startsAt ? new Date(startsAt).toISOString() : null,
        },
        [...selected],
      )
      router.replace(`/groups/${groupId}/games/${created.game_id}`)
    } catch (err) {
      console.error('Failed to open tournament:', err)
      setError(errorText(t, err instanceof TournamentError ? err.code : 'network'))
      setSaving(false)
    }
  }

  const choice = (on: boolean) =>
    `rounded-[10px] border transition-colors active:scale-[0.97] ${
      on ? 'bg-accent/15 border-accent text-accent' : 'bg-surface border-border text-text-primary'
    }`
  const row = 'w-full min-h-14 px-4 flex items-center gap-3 text-base text-start active:bg-surface-elevated/60'

  const days = firstDay ? [0, 1, 2, 3].map((n) => addDays(firstDay, n)) : []
  const customDay = later && day && !days.some((d) => sameDay(d, day)) ? day : null

  return (
    <>
      <PageHeader title={t.tour.newTitle} showBack />

      <main className="flex-1 px-4 pt-4 pb-6 flex flex-col gap-6">
        <div className="flex flex-col gap-3">
          <input
            aria-label={t.tour.nameLabel}
            value={name}
            onChange={(e) => setTypedName(e.target.value)}
            maxLength={80}
            className="w-full h-12 rounded-[var(--radius-input)] bg-surface-elevated border border-border px-3 text-base font-semibold focus:outline-none focus:border-accent"
          />

          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface border border-border" role="group">
            {[false, true].map((isLater) => (
              <button
                key={String(isLater)}
                type="button"
                aria-pressed={later === isLater}
                onClick={() => (isLater ? chooseLater() : setLater(false))}
                className={`h-11 rounded-[9px] text-base font-semibold transition-colors ${
                  later === isLater ? 'bg-accent text-black' : 'text-text-secondary'
                }`}
              >
                {isLater ? t.tour.later : t.tour.now}
              </button>
            ))}
          </div>

          {later && day && now && (
            <div className="home-reveal flex flex-col gap-3">
              <div className="grid grid-cols-5 gap-2">
                {days.map((d) => {
                  const on = sameDay(d, day)
                  return (
                    <button
                      key={d.getTime()}
                      type="button"
                      aria-pressed={on}
                      onClick={() => pickDay(d)}
                      className={`${choice(on)} h-[60px] flex flex-col items-center justify-center`}
                    >
                      <span className={`text-sm ${on ? '' : 'text-text-secondary'}`}>
                        {sameDay(d, now) ? t.tour.today : weekday(d, locale)}
                      </span>
                      <span className="text-[17px] font-bold tabular-nums">{ltr(dayMonth(d))}</span>
                    </button>
                  )
                })}
                <button
                  type="button"
                  aria-label={t.tour.otherDate}
                  aria-pressed={!!customDay}
                  onClick={() => dateInput.current?.showPicker?.()}
                  className={`${choice(!!customDay)} relative h-[60px] flex flex-col items-center justify-center`}
                >
                  <Icon name="calendar" className="w-5 h-5 text-accent" />
                  {customDay && (
                    <span className="text-[15px] font-bold tabular-nums">{ltr(dayMonth(customDay))}</span>
                  )}
                  {/* On phones the tap lands on the input itself, which opens the wheel. */}
                  <input
                    ref={dateInput}
                    type="date"
                    tabIndex={-1}
                    aria-hidden
                    min={isoDay(firstDay ?? now)}
                    value={isoDay(day)}
                    onChange={(e) => {
                      const [y, m, d] = e.target.value.split('-').map(Number)
                      if (!y) return
                      const next = new Date(y, m - 1, d)
                      if (firstDay && next >= firstDay) pickDay(next)
                    }}
                    className="absolute inset-0 w-full h-full opacity-0"
                  />
                </button>
              </div>
              <div className={cardClass}>
                <StepperRow
                  label={t.tour.hour}
                  value={ltr(formatHour(atMinutes(day, slot).getTime()))}
                  less={t.tour.less}
                  more={t.tour.more}
                  canLess={slot - 30 >= (sameDay(day, now) ? nextSlot(now) : 0)}
                  canMore={slot < LAST_SLOT}
                  onStep={(d) => setSlot(slot + d * 30)}
                />
              </div>
            </div>
          )}
        </div>

        <section className="flex flex-col gap-3.5">
          <SectionHead title={t.tour.whoPlays} count={count} />
          <div className="grid grid-cols-5 gap-x-1 gap-y-3.5">
            {players.map((p) => {
              const on = selected.has(p.id)
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setSelected((prev) => {
                      const next = new Set(prev)
                      if (!next.delete(p.id)) next.add(p.id)
                      return next
                    })
                  }
                  className="min-w-0 flex flex-col items-center gap-1.5 active:scale-95 transition-transform"
                >
                  <span
                    className={`p-[3px] rounded-full border-2 transition-colors ${on ? 'border-accent' : 'border-transparent'}`}
                  >
                    <span className={`block transition-opacity ${on ? '' : 'opacity-45'}`}>
                      <PlayerAvatar playerId={p.avatarSeed} imageUrl={p.imageUrl} name={p.name} size={48} />
                    </span>
                  </span>
                  <span className={`w-full truncate text-center text-[15px] leading-5 ${on ? '' : 'text-text-secondary'}`}>
                    {p.name}
                  </span>
                </button>
              )
            })}
          </div>
          <DashedButton onClick={() => setSheet('player')}>{t.tour.newPlayer}</DashedButton>
        </section>

        <div className={cardClass}>
          <StepperRow
            label={t.tour.buyIn}
            value={cash(buyIn, t, 'ILS')}
            less={t.tour.less}
            more={t.tour.more}
            canLess={stepBuyIn(buyIn, -1) !== buyIn}
            canMore={stepBuyIn(buyIn, 1) !== buyIn}
            onStep={(d) => setBuyIn(stepBuyIn(buyIn, d))}
          />
          <StepperRow
            label={t.tour.breaks}
            value={String(breaks)}
            less={t.tour.less}
            more={t.tour.more}
            canLess={breaks > 0}
            canMore={breaks < MAX_BREAKS}
            onStep={(d) => {
              setBreaks(breaks + d)
              setEditedLevels(null)
            }}
          />
          {breaks > 0 && (
            <StepperRow
              label={t.tour.breakLength}
              value={fill(t.tour.minutes, { n: breakMinutes })}
              less={t.tour.less}
              more={t.tour.more}
              canLess={breakMinutes > BREAK_MINUTES[0]}
              canMore={breakMinutes < BREAK_MINUTES[BREAK_MINUTES.length - 1]}
              onStep={(d) => {
                const i = (BREAK_MINUTES as readonly number[]).indexOf(breakMinutes) + d
                setBreakMinutes(BREAK_MINUTES[i])
                setEditedLevels(null)
              }}
            />
          )}
        </div>

        <section className="flex flex-col gap-3">
          <SectionHead title={t.tour.howLong} />
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['fast', t.tour.paceFast],
                ['regular', t.tour.paceRegular],
                ['long', t.tour.paceLong],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={pace === key}
                onClick={() => {
                  setPace(key)
                  setStackChoice(null)
                  setEditedLevels(null)
                }}
                className={`${choice(pace === key)} h-[52px] text-base font-semibold whitespace-nowrap`}
              >
                {label}
              </button>
            ))}
          </div>

          <GoldCard>
            <div className="flex items-baseline justify-between">
              <span className="text-[34px] leading-10 font-bold tabular-nums">
                ≈ {ltr(formatDuration(estimate))}
                <span className="text-lg font-semibold"> {t.tour.hours}</span>
              </span>
              <span className="text-lg font-semibold text-accent tabular-nums">
                {now && fill(t.tour.endsAt, { time: ltr(at(estimate * 60_000)) })}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 mt-4">
              <button
                type="button"
                aria-expanded={stackOpen}
                onClick={() => setStackOpen(!stackOpen)}
                className="min-h-16 rounded-[10px] bg-accent/12 active:bg-accent/20"
              >
                <Fact label={t.tour.stack}>
                  <span className="flex items-center gap-1.5">
                    {thousands(stack)}
                    <Icon name="pencil" className="w-[15px] h-[15px] text-accent" />
                  </span>
                </Fact>
              </button>
              <Fact label={t.tour.level}>{fill(t.tour.minutes, { n: minutes })}</Fact>
              <Fact label={t.tour.blinds}>{blindsOf(levels.find((l) => l.kind === 'level')!)}</Fact>
            </div>
            {stackOpen && (
              <div className="home-reveal grid grid-cols-4 gap-1.5 mt-4">
                {STACKS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={stack === s}
                    onClick={() => {
                      setStackChoice(s)
                      setEditedLevels(null)
                    }}
                    className={`${choice(stack === s)} h-11 text-base font-semibold tabular-nums`}
                  >
                    {thousands(s)}
                  </button>
                ))}
              </div>
            )}
            {(stack !== PACES[pace].stack || editedLevels) && (
              <button
                type="button"
                onClick={() => {
                  setStackChoice(null)
                  setEditedLevels(null)
                }}
                className="min-h-11 mt-2 text-[15px] font-semibold text-accent active:opacity-70"
              >
                {t.tour.backToSuggested}
              </button>
            )}
          </GoldCard>
        </section>

        <div className={cardClass}>
          {(
            [
              [
                'rebuy',
                t.tour.rebuy,
                rebuyUntil == null
                  ? t.tour.noRebuy
                  : fill(t.tour.until, { time: ltr(at(rebuyCloseMs(levels, rebuyUntil) ?? 0)) }),
              ],
              ['prizes', t.tour.prizes, ltr(paid.join(' / '))],
              ['levels', t.tour.structure, fill(t.tour.levelsCount, { n: playLevels })],
            ] as const
          ).map(([key, label, value]) => (
            <button key={key} type="button" onClick={() => setSheet(key)} className={row}>
              <span className="flex-1">{label}</span>
              <span className="text-[15px] text-text-secondary tabular-nums">{now && value}</span>
              <ChevronForward className="text-text-secondary shrink-0 ltr:scale-x-[-1]" />
            </button>
          ))}
        </div>
      </main>

      <ActionBar>
        {error && (
          <p role="alert" className="text-[15px] text-negative text-center">
            {error}
          </p>
        )}
        <Button fullWidth size="lg" className="min-h-14 rounded-xl" onClick={open} disabled={!now || !name.trim() || saving}>
          {saving
            ? t.common.loading
            : later && day
              ? fill(t.tour.schedule, {
                  day: dayName(day),
                  time: ltr(formatHour(atMinutes(day, slot).getTime())),
                })
              : t.tour.open}
        </Button>
      </ActionBar>

      <NewPlayerSheet
        open={sheet === 'player'}
        onClose={() => setSheet(null)}
        groupId={groupId}
        onAdded={(p) => {
          setPlayers((prev) => [...prev, p])
          setSelected((prev) => new Set(prev).add(p.id))
          setSheet(null)
        }}
      />

      <BottomSheet open={sheet === 'rebuy'} onClose={() => setSheet(null)} title={t.tour.rebuy}>
        <div className={cardClass}>
          {[null, ...levelNumbers(levels).filter((n) => n != null)].map((n) => (
            <button
              key={n ?? 'none'}
              type="button"
              aria-pressed={rebuyUntil === n}
              onClick={() => {
                setRebuyLevel(n)
                setSheet(null)
              }}
              className={`${row} ${rebuyUntil === n ? 'text-accent font-semibold bg-accent/10' : ''}`}
            >
              <span className="flex-1">{n == null ? t.tour.noRebuy : fill(t.tour.untilLevel, { n })}</span>
              {n != null && (
                <span className="text-[15px] text-text-secondary tabular-nums">{at(rebuyCloseMs(levels, n) ?? 0)}</span>
              )}
            </button>
          ))}
        </div>
      </BottomSheet>

      {sheet === 'prizes' && (
        <PrizesSheet
          onClose={() => setSheet(null)}
          percents={percents}
          suggested={autoPercents(count)}
          onSave={(p) => {
            setPercents(p)
            setSheet(null)
          }}
        />
      )}

      <LevelsSheet
        open={sheet === 'levels'}
        onClose={() => setSheet(null)}
        levels={levels}
        onChange={setEditedLevels}
        startsAt={(ls, i) => (startsAt == null ? null : startsAt + startMs(ls, i))}
        doneLabel={t.tour.done}
        onDone={() => setSheet(null)}
      />
    </>
  )
}

const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
