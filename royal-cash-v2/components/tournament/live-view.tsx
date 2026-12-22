'use client'

import { useState } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { fill } from '@/lib/i18n/fill'
import {
  actualStarts,
  clockFace,
  estimateFinish,
  formatClock,
  formatHour,
  hourAt,
  slipMinutes,
  type ClockPosition,
} from '@/lib/tournament/clock'
import { autoPercents, levelNumbers, startMs } from '@/lib/tournament/structure'
import type { TournamentEvent, TournamentState } from '@/lib/tournament/types'
import { PlayerAvatar } from '@/components/games/player-avatar'
import { TrophyIcon } from '@/components/home/home-bits'
import {
  bannerText,
  blindsOf,
  cardClass,
  cash,
  DashedButton,
  Fact,
  Icon,
  ltr,
  thousands,
  toneClass,
} from './bits'
import type { TourPlayer } from './tour-player'

export type LiveTab = 'structure' | 'players' | 'prizes' | 'log'

const mainButton =
  'w-full min-h-[52px] rounded-[10px] text-[17px] flex items-center justify-center gap-2 active:brightness-90'

/** Levels listed below the current one before "more". */
const AHEAD = 6

export function LiveView({
  state,
  position,
  elapsedMs,
  now,
  events,
  people,
  names,
  tab,
  onTab,
  busy,
  rebuyOpen,
  onToggle,
  onAddLevels,
  onBust,
  onRebuy,
  onNewPlayer,
  onWinner,
  onUndo,
}: {
  state: TournamentState
  position: ClockPosition
  elapsedMs: number
  now: number | null
  events: TournamentEvent[]
  people: Map<string, TourPlayer>
  /** Account id → name, for who did what. */
  names: Map<string, string>
  tab: LiveTab
  onTab: (tab: LiveTab) => void
  busy: boolean
  rebuyOpen: boolean
  onToggle: () => void
  onAddLevels?: () => void
  onBust: () => void
  /** The screen of who buys more. */
  onRebuy: () => void
  onNewPlayer: () => void
  /** Only one is left: who won. */
  onWinner: () => void
  onUndo: (event: TournamentEvent) => void
}) {
  const { t } = useLocale()
  const paused = state.state === 'paused'
  const { isBreak, nextLevel } = position
  const back = nextLevel ? fill(t.tour.backTo, { blinds: blindsOf(nextLevel) }) : t.tour.breakTitle
  // With nothing more pressing to say, it says how long re-entry is open.
  const banner =
    bannerText(t, state, position, now, back) ??
    (rebuyOpen
      ? {
          icon: 'clock' as const,
          text: fill(t.tour.rebuyOpenFor, { time: ltr(formatClock(state.rebuy_close_ms! - elapsedMs)) }),
          tone: 'warning' as const,
        }
      : null)
  const decided = state.players_left === 1
  const slip = now ? slipMinutes(state.started_at, elapsedMs, now) : 0
  const shownLevel = isBreak ? nextLevel : position.level
  const face = clockFace(position)
  const levelEnd = startMs(state.levels, position.index + 1)
  const tabs: [LiveTab, string][] = [
    ['structure', t.tour.tabStructure],
    ['players', t.tour.tabPlayers],
    ['prizes', t.tour.tabPrizes],
    ['log', t.tour.tabLog],
  ]

  return (
    <>
      {banner && (
        <div
          role="status"
          className={`min-h-12 px-3 rounded-xl border flex items-center gap-2 text-[15px] font-semibold tabular-nums ${toneClass[banner.tone]}`}
        >
          <Icon name={banner.icon} className="w-[18px] h-[18px]" />
          <span className="flex-1">{banner.text}</span>
          {rebuyOpen && !decided && (
            <button
              type="button"
              onClick={onRebuy}
              className="-me-1.5 h-9 px-4 rounded-lg bg-warning text-black font-semibold active:brightness-90 relative after:absolute after:-inset-y-1.5 after:inset-x-0"
            >
              {t.tour.rebuy}
            </button>
          )}
        </div>
      )}

      <section className="flex flex-col items-center">
        <span className="text-base font-semibold text-text-secondary">
          {isBreak
            ? t.tour.breakTitle
            : position.isLast
              ? t.tour.lastLevel
              : fill(t.tour.levelN, { n: ltr(position.number) })}
        </span>
        <span
          dir="ltr"
          role="timer"
          className={`font-bold leading-none tracking-[-0.02em] tabular-nums ${paused ? 'clock-blink' : ''}`}
          style={{ fontSize: face.length > 5 ? 'min(24vw, 130px)' : 'min(29.7vw, 160px)' }}
        >
          {face}
        </span>
        <div
          role="progressbar"
          aria-label={t.tour.timeLeft}
          aria-valuenow={Math.round(position.fraction * 100)}
          className="w-full h-1.5 rounded-full bg-border mt-1.5 overflow-hidden"
        >
          <div className="h-full rounded-full bg-accent" style={{ width: `${position.fraction * 100}%` }} />
        </div>
        {isBreak && <span className="text-base text-text-secondary mt-3">{t.tour.afterBreak}</span>}
        <span className={`text-[44px] leading-[50px] font-bold tabular-nums text-accent ${isBreak ? '' : 'mt-3'}`}>
          {shownLevel ? blindsOf(shownLevel) : ''}
        </span>
        <span className="text-[15px] mt-1 tabular-nums min-h-[22px]">
          {isBreak
            ? now && fill(t.tour.playAgainAt, { time: ltr(formatHour(hourAt(levelEnd, elapsedMs, now))) })
            : nextLevel && (
                <>
                  {t.tour.nextIs} {blindsOf(nextLevel)}
                  {position.breakInMs != null && (
                    <>
                      {' · '}
                      {t.tour.breakIn} {ltr(formatClock(position.breakInMs))}
                    </>
                  )}
                </>
              )}
        </span>
      </section>

      {position.isLast && onAddLevels && <DashedButton onClick={onAddLevels}>{t.tour.addLevels}</DashedButton>}

      <div className="grid grid-cols-3 gap-2">
        {[
          [t.tour.left, ltr(`${state.players_left}/${state.players.length}`)],
          [
            t.tour.average,
            thousands(Math.round((state.entries * state.starting_stack) / Math.max(1, state.players_left))),
          ],
          [t.tour.pot, cash(state.pot, t, state.currency)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-surface border border-border py-2.5 px-1.5">
            <Fact label={label}>{value}</Fact>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-center gap-2 min-h-7 text-lg font-semibold tabular-nums">
        <span>
          {t.tour.end} ≈ {now && ltr(formatHour(estimateFinish(state, state.players.length, elapsedMs, now)))}
        </span>
        {slip !== 0 && (
          <span className="rounded-full bg-warning/15 px-2.5 py-0.5 text-[15px] text-warning">
            {fill(t.tour.shift, { n: ltr(slip > 0 ? `+${slip}` : `−${-slip}`) })}
          </span>
        )}
      </div>

      {decided ? (
        <button type="button" onClick={onWinner} className={`${mainButton} bg-accent text-black font-semibold`}>
          <TrophyIcon className="w-5 h-5" />
          {fill(t.tour.isWinner, { name: people.get(state.players.find((p) => !p.out)?.player_id ?? '')?.name ?? '' })}
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onToggle}
            disabled={busy}
            className={`${mainButton} ${
              paused ? 'bg-accent text-black font-semibold' : 'bg-surface-elevated border border-border'
            }`}
          >
            <Icon name={paused ? 'play' : 'pause'} className="w-[18px] h-[18px]" />
            {paused ? t.tour.resume : t.tour.pause}
          </button>
          <button
            type="button"
            onClick={onBust}
            className={`${mainButton} ${
              paused ? 'bg-surface-elevated border border-border' : 'bg-accent text-black font-semibold'
            }`}
          >
            {rebuyOpen ? t.tour.bustOrRebuy : t.tour.bust}
          </button>
        </div>
      )}

      <div role="tablist" className="flex rounded-lg border border-border overflow-hidden">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => onTab(key)}
            className={`flex-1 h-11 text-[15px] font-medium transition-colors ${
              tab === key ? 'bg-accent/15 text-accent' : 'bg-surface text-text-secondary'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'structure' && (
        <Structure state={state} position={position} elapsedMs={elapsedMs} now={now} events={events} />
      )}
      {tab === 'players' && (
        <>
        <div className={cardClass}>
          {[...state.players]
            .sort((a, b) => Number(a.out) - Number(b.out) || (a.place ?? 0) - (b.place ?? 0))
            .map((p) => {
              const person = people.get(p.player_id)
              return (
                <div key={p.player_id} className={`min-h-[52px] px-4 flex items-center gap-3 ${p.out ? 'opacity-50' : ''}`}>
                  <PlayerAvatar
                    playerId={person?.avatarSeed ?? p.player_id}
                    imageUrl={person?.imageUrl}
                    name={person?.name}
                    size={34}
                    muted={p.out}
                  />
                  <span className="flex-1 min-w-0 truncate text-base">{person?.name ?? ''}</span>
                  {p.entries > 1 && (
                    <span className="text-[15px] text-text-secondary tabular-nums">
                      {fill(t.tour.entriesN, { n: ltr(p.entries) })}
                    </span>
                  )}
                  {p.out && (
                    <span className="text-[15px] text-text-secondary">
                      {p.place ? fill(t.tour.place, { n: ltr(p.place) }) : t.tour.out}
                    </span>
                  )}
                </div>
              )
            })}
        </div>
        {rebuyOpen && <DashedButton onClick={onNewPlayer}>{t.tour.newPlayer}</DashedButton>}
        </>
      )}
      {tab === 'prizes' && (
        <div className={cardClass}>
          {state.prizes.map((prize, i) => (
            <div key={i} className="min-h-14 px-4 flex items-center gap-7 text-base">
              <span className="flex-1">{fill(t.tour.place, { n: ltr(i + 1) })}</span>
              <span className="text-text-secondary tabular-nums">
                {ltr(`${(state.payout_percents ?? autoPercents(state.players.length))[i] ?? 0}%`)}
              </span>
              <span className={`min-w-16 text-end text-lg font-bold tabular-nums ${i === 0 ? 'text-accent' : ''}`}>
                {cash(prize, t, state.currency)}
              </span>
            </div>
          ))}
        </div>
      )}
      {tab === 'log' && <Log events={events} names={names} people={people} canEdit={state.can_edit} onUndo={onUndo} />}
    </>
  )
}

function Structure({
  state,
  position,
  elapsedMs,
  now,
  events,
}: {
  state: TournamentState
  position: ClockPosition
  elapsedMs: number
  now: number | null
  events: TournamentEvent[]
}) {
  const { t } = useLocale()
  const [all, setAll] = useState(false)
  const { levels } = state
  const numbers = levelNumbers(levels)
  const began = now ? actualStarts(levels, events, now) : []
  const until = all ? levels.length : Math.min(levels.length, position.index + 1 + AHEAD)
  const hidden = levels.length - until

  return (
    <div className={cardClass}>
      {levels.slice(0, until).map((l, i) => {
        const past = i < position.index
        const current = i === position.index
        const start = startMs(levels, i)
        const at = !now ? null : i <= position.index ? began[i] : hourAt(start, elapsedMs, now)
        const time = at && (i > position.index ? <>≈ {ltr(formatHour(at))}</> : formatHour(at))
        const closing = state.rebuy_close_ms === start && i > 0
        return (
          <div
            key={i}
            aria-current={current || undefined}
            className={`min-h-11 px-4 flex items-center gap-3 text-base tabular-nums ${
              past ? 'text-text-secondary' : ''
            } ${current ? 'bg-accent/15' : ''}`}
          >
            {l.kind === 'break' ? (
              <span className={`flex items-center gap-2 ${past ? '' : 'text-accent'}`}>
                <Icon name="cup" className="w-4 h-4" />
                {fill(t.tour.breakOf, { n: ltr(Math.round(l.duration_sec / 60)) })}
                {closing && !past && !current && ` · ${t.tour.rebuyCloses}`}
              </span>
            ) : (
              <>
                <span className={`w-14 text-[15px] ${current ? '' : 'text-text-secondary'}`}>
                  {fill(t.tour.levelN, { n: ltr(numbers[i] ?? 0) })}
                </span>
                <span className={past ? 'font-medium' : 'font-semibold'}>{blindsOf(l)}</span>
              </>
            )}
            {past && <Icon name="check" className="w-4 h-4" />}
            {current && (
              <span className="rounded-full bg-accent px-2 text-sm font-semibold text-black">{t.tour.current}</span>
            )}
            <span className="ms-auto text-[15px] text-text-secondary">{time}</span>
          </div>
        )
      })}
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="w-full min-h-11 text-[15px] text-accent active:bg-surface-elevated/60"
        >
          {fill(t.tour.moreLevels, { n: ltr(levels.slice(until).filter((l) => l.kind === 'level').length) })}
        </button>
      )}
    </div>
  )
}

type Moved = { player_id: string; action: 'out' | 'rebuy' | 'late' | 'removed' }

function Log({
  events,
  names,
  people,
  canEdit,
  onUndo,
}: {
  events: TournamentEvent[]
  names: Map<string, string>
  people: Map<string, TourPlayer>
  canEdit: boolean
  onUndo: (event: TournamentEvent) => void
}) {
  const { t } = useLocale()
  const [open, setOpen] = useState<number | null>(null)
  const said = { out: t.tour.leavesNamed, rebuy: t.tour.boughtMore, late: t.tour.joined, removed: t.tour.entryBack }
  const label = (e: TournamentEvent) => {
    const moved = e.payload.players as Moved[] | undefined
    if (moved?.length) {
      return moved.map((p) => fill(said[p.action], { name: people.get(p.player_id)?.name ?? '' })).join(' · ')
    }
    if (e.type !== 'adjust') return t.tour.log[e.type]
    return Number(e.payload.shift_ms ?? 0) <= 0 ? t.tour.log.adjustMore : t.tour.log.adjustLess
  }
  // A pause is taken back with the button that does the opposite, and a start
  // only while nothing has happened since.
  const last = events.filter((e) => !e.undone_at && e.type !== 'undo').at(-1)
  const canUndo = (e: TournamentEvent) =>
    !e.undone_at &&
    !['created', 'pause', 'resume', 'finish', 'undo'].includes(e.type) &&
    (e.type !== 'settings' || canEdit) &&
    (e.type !== 'start' || e === last)

  return (
    <div className={cardClass}>
      {[...events].reverse().map((e) => {
        const who = e.actor && names.get(e.actor)
        return (
          <div key={e.id}>
            <button
              type="button"
              aria-expanded={open === e.id}
              onClick={() => setOpen(open === e.id ? null : e.id)}
              className={`w-full min-h-12 px-4 py-2 flex items-center gap-3 text-start text-base active:bg-surface-elevated/60 ${
                e.undone_at ? 'text-text-secondary line-through' : ''
              }`}
            >
              <span className="flex-1">{label(e)}</span>
              <span className="text-[15px] text-text-secondary tabular-nums">{formatHour(Date.parse(e.created_at))}</span>
            </button>
            {open === e.id && (who || canUndo(e)) && (
              <div className="px-4 pb-2.5 flex items-center gap-3">
                <span className="flex-1 text-[15px] text-text-secondary">{who && fill(t.tour.logBy, { name: who })}</span>
                {canUndo(e) && (
                  <button
                    type="button"
                    onClick={() => onUndo(e)}
                    className="min-h-11 px-4 rounded-[10px] bg-surface-elevated border border-border text-[15px] font-semibold active:brightness-90"
                  >
                    {t.tour.undoAction}
                  </button>
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
