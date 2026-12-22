'use client'

import { useEffect, useRef, useState } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { fill } from '@/lib/i18n/fill'
import { formatClock } from '@/lib/tournament/clock'
import type { TournamentPlayer, TournamentState } from '@/lib/tournament/types'
import { useCountUp } from '@/components/home/home-bits'
import { Button } from '@/components/ui/button'
import { cash, DashedButton, Icon, ltr, toneClass } from './bits'
import { Podium } from './podium'
import type { TourPlayer } from './tour-player'

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
/** The first step grows a little with every re-entry, up to this. */
const STEP = { base: 60, perRebuy: 5, max: 100 }

/**
 * Who buys more. The cash table's cards, where every tap is an entry. The pot
 * reacts to a change from any phone, not only to a tap on this one.
 */
export function RebuyView({
  state,
  people,
  open,
  leftMs,
  onAdd,
  onRemove,
  onNewPlayer,
  onBack,
}: {
  state: TournamentState
  people: Map<string, TourPlayer>
  open: boolean
  /** Until re-entry closes. */
  leftMs: number
  onAdd: (playerId: string) => void
  onRemove: (playerId: string) => void
  onNewPlayer: () => void
  onBack: () => void
}) {
  const { t } = useLocale()
  const pot = useCountUp(state.pot, 600, state.pot)
  const potRef = useRef<HTMLSpanElement>(null)
  const cards = useRef(new Map<string, HTMLDivElement>())
  const [said, setSaid] = useState<{ id: string; text: string } | null>(null)

  const before = useRef(new Map(state.players.map((p) => [p.player_id, p.entries])))
  const amount = cash(state.buy_in, t, state.currency)
  useEffect(() => {
    const was = before.current
    before.current = new Map(state.players.map((p) => [p.player_id, p.entries]))
    for (const p of state.players) {
      const more = p.entries - (was.get(p.player_id) ?? 0)
      if (more === 0) continue
      const name = people.get(p.player_id)?.name ?? ''
      const line = more < 0 ? t.tour.entryBack : was.has(p.player_id) ? t.tour.boughtMore : t.tour.joined
      setSaid({ id: p.player_id, text: fill(line, { name }) })
      if (calm()) continue
      const card = cards.current.get(p.player_id)
      card?.animate([{ borderColor: '#e8c96a', boxShadow: '0 0 0 3px rgba(201,168,76,.35)' }, {}], { duration: 900 })
      if (more > 0 && card && potRef.current) fly(card, potRef.current, `+${amount}`)
    }
  }, [state.players, people, amount, t])

  const top = Math.min(STEP.max, STEP.base + STEP.perRebuy * (state.entries - state.players.length))

  return (
    <main className="flex-1 px-4 pt-3 pb-6 flex flex-col gap-3">
      <div className="flex flex-col items-center">
        <span className="text-base text-text-secondary">{open ? t.tour.pot : t.tour.finalPot}</span>
        <span ref={potRef} className="text-[46px] leading-[54px] font-bold tabular-nums text-accent">
          {cash(pot, t, state.currency)}
        </span>
        <span className="text-[15px] text-text-secondary tabular-nums">
          {fill(t.tour.entriesN, { n: ltr(state.entries) })}
        </span>
      </div>
      <Podium
        prizes={state.prizes}
        places={Math.min(3, state.prizes.length)}
        top={top}
        currency={state.currency}
      />

      <div
        role="status"
        className={`min-h-12 px-3 rounded-xl border flex items-center gap-2 text-[15px] font-semibold tabular-nums ${
          open ? toneClass.warning : 'bg-surface-elevated border-border'
        }`}
      >
        <Icon name={open ? 'clock' : 'check'} className="w-[18px] h-[18px]" />
        {open ? fill(t.tour.rebuyOpenFor, { time: ltr(formatClock(leftMs)) }) : t.tour.rebuyClosed}
      </div>
      {open && (
        <p aria-live="polite" className="min-h-6 text-center text-base font-semibold">
          {said?.text}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        {state.players.map((p) => (
          <EntryCard
            key={p.player_id}
            ref={(el) => {
              if (el) cards.current.set(p.player_id, el)
              else cards.current.delete(p.player_id)
            }}
            player={p}
            name={people.get(p.player_id)?.name ?? ''}
            paid={cash(p.entries * state.buy_in, t, state.currency)}
            open={open}
            lit={open && said?.id === p.player_id}
            onAdd={() => onAdd(p.player_id)}
            onRemove={() => onRemove(p.player_id)}
          />
        ))}
      </div>

      {open ? (
        <DashedButton onClick={onNewPlayer}>{t.tour.newPlayer}</DashedButton>
      ) : (
        <Button variant="secondary" fullWidth size="lg" onClick={onBack}>
          {t.tour.toClock}
        </Button>
      )}
    </main>
  )
}

function EntryCard({
  ref,
  player,
  name,
  paid,
  open,
  lit,
  onAdd,
  onRemove,
}: {
  ref: (el: HTMLDivElement | null) => void
  player: TournamentPlayer
  name: string
  paid: string
  open: boolean
  lit: boolean
  onAdd: () => void
  onRemove: () => void
}) {
  const { t } = useLocale()
  const step =
    'w-11 h-11 rounded-lg text-xl font-medium leading-none active:scale-95 transition-transform border disabled:opacity-30 disabled:active:scale-100'
  return (
    <div
      ref={ref}
      className={`rounded-xl bg-surface border p-2.5 flex flex-col items-center gap-0.5 ${lit ? 'border-accent' : 'border-border'}`}
    >
      <div className={`flex items-center justify-center gap-2 max-w-full text-base font-semibold ${player.out ? 'opacity-50' : ''}`}>
        <span className="truncate">{name}</span>
        <span className="text-text-muted" aria-hidden>
          ·
        </span>
        <span className="text-accent tabular-nums shrink-0">{paid}</span>
      </div>
      <span className={`text-[15px] ${player.out ? 'text-text-secondary' : 'text-positive'}`}>
        {player.out ? t.tour.out : t.tour.inPlay}
      </span>
      {open && (
        <div dir="ltr" className="flex items-center gap-1.5 mt-1.5">
          <button
            type="button"
            aria-label={fill(t.tour.removeEntry, { name })}
            disabled={player.entries < 2}
            onClick={onRemove}
            className={`${step} bg-surface-elevated border-border`}
          >
            −
          </button>
          <span className="w-9 text-center text-[17px] font-semibold tabular-nums">{player.entries}</span>
          <button
            type="button"
            aria-label={fill(t.tour.addEntry, { name })}
            onClick={onAdd}
            className={`${step} bg-accent/12 border-accent/30 text-accent`}
          >
            +
          </button>
        </div>
      )}
    </div>
  )
}

/** "+₪100" leaves the card and lands in the pot, which gives a little jump. */
function fly(from: HTMLElement, to: HTMLElement, text: string) {
  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  const chip = document.createElement('span')
  chip.dir = 'ltr'
  chip.textContent = text
  chip.setAttribute('aria-hidden', 'true')
  Object.assign(chip.style, {
    position: 'fixed',
    left: `${a.left + a.width / 2}px`,
    top: `${a.top + a.height / 2}px`,
    zIndex: '60',
    pointerEvents: 'none',
    fontWeight: '700',
    fontSize: '20px',
    color: '#e8c96a',
    textShadow: '0 1px 6px #000',
  })
  document.body.append(chip)
  const x = b.left + b.width / 2 - (a.left + a.width / 2)
  const y = b.top + b.height / 2 - (a.top + a.height / 2)
  chip.animate(
    [
      { transform: 'translate(-50%, -50%) scale(.8)', opacity: 0 },
      { transform: 'translate(-50%, -110%) scale(1.15)', opacity: 1, offset: 0.25 },
      { transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(.9)`, opacity: 0.2 },
    ],
    { duration: 650, easing: 'cubic-bezier(.4, 0, .2, 1)' },
  ).onfinish = () => {
    chip.remove()
    to.animate([{ transform: 'none' }, { transform: 'scale(1.08)' }, { transform: 'none' }], { duration: 260 })
  }
}
