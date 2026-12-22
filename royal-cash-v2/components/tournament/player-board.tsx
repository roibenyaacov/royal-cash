'use client'

import { Fragment, useEffect, useRef, useState } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { fill } from '@/lib/i18n/fill'
import type { BustItem } from '@/lib/db/tournaments'
import type { TournamentEvent, TournamentPlayer, TournamentState } from '@/lib/tournament/types'
import { PlayerAvatar } from '@/components/games/player-avatar'
import { useCountUp } from '@/components/home/home-bits'
import { cash, Icon, ltr } from './bits'
import type { TourPlayer } from './tour-player'

const COLUMNS = 4
const MEDALS = ['🥇', '🥈', '🥉']
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

type Moved = { player_id: string; action: string }
const movedIn = (e: TournamentEvent) => (e.undone_at ? [] : ((e.payload.players as Moved[] | undefined) ?? []))

/** The knock-out that can still be taken back for this player: nothing happened to anyone in it since. */
function undoableBust(events: TournamentEvent[], playerId: string): TournamentEvent | null {
  const latest = (id: string) => events.filter((e) => movedIn(e).some((m) => m.player_id === id)).at(-1)
  const e = latest(playerId)
  if (!e || !movedIn(e).some((m) => m.player_id === playerId && m.action === 'out')) return null
  return movedIn(e).every((m) => latest(m.player_id) === e) ? e : null
}

/**
 * The money and the players, right under the clock. A tap on a face opens what
 * can happen to that player, and a tap there records it at once.
 */
export function PlayerBoard({
  state,
  people,
  events,
  rebuyOpen,
  onBust,
  onReturn,
  onRemoveEntry,
  onUndo,
  onSeveral,
  onNewPlayer,
}: {
  state: TournamentState
  people: Map<string, TourPlayer>
  events: TournamentEvent[]
  rebuyOpen: boolean
  onBust: (item: BustItem) => void
  /** Someone who is out buys back in. */
  onReturn: (playerId: string) => void
  onRemoveEntry: (playerId: string) => void
  onUndo: (event: TournamentEvent) => void
  /** More than one on the same hand. */
  onSeveral: () => void
  onNewPlayer: () => void
}) {
  const { t } = useLocale()
  const [open, setOpen] = useState<string | null>(null)
  const pot = useCountUp(state.pot, 600, state.pot)
  const potRef = useRef<HTMLSpanElement>(null)
  const faces = useRef(new Map<string, HTMLElement>())
  const nameOf = (id: string) => people.get(id)?.name ?? ''
  const amount = cash(state.buy_in, t, state.currency)

  // An entry from any phone shows here, not only one from this one.
  const before = useRef(new Map(state.players.map((p) => [p.player_id, p.entries])))
  useEffect(() => {
    const was = before.current
    before.current = new Map(state.players.map((p) => [p.player_id, p.entries]))
    if (calm()) return
    for (const p of state.players) {
      if (p.entries <= (was.get(p.player_id) ?? 0)) continue
      const face = faces.current.get(p.player_id)
      if (!face || !potRef.current) continue
      face.animate([{ transform: 'none' }, { transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 420 })
      fly(face, potRef.current, `+${amount}`)
    }
  }, [state.players, amount])

  const playing = state.players.filter((p) => !p.out)
  const order = [
    ...playing,
    ...state.players.filter((p) => p.out).sort((a, b) => (a.place ?? 0) - (b.place ?? 0)),
  ]
  const at = order.findIndex((p) => p.player_id === open)
  // The choices open under the row of the face that was tapped.
  const panelAfter = at < 0 ? -1 : Math.min(order.length, (Math.floor(at / COLUMNS) + 1) * COLUMNS) - 1
  const paid = state.prizes.filter((p) => p > 0)
  // The last one in has won: there is nobody left to knock them out.
  const contest = playing.length > 1

  const choices = (p: TournamentPlayer) => {
    if (!p.out) {
      return [
        ...(rebuyOpen
          ? [{ label: fill(t.tour.rebuyFor, { amount }), main: true, go: () => onBust({ player_id: p.player_id, rebuy: true }) }]
          : []),
        { label: t.tour.leftIt, main: !rebuyOpen, go: () => onBust({ player_id: p.player_id, rebuy: false }) },
      ]
    }
    const bust = undoableBust(events, p.player_id)
    return [
      ...(rebuyOpen ? [{ label: t.tour.backWithRebuy, main: true, go: () => onReturn(p.player_id) }] : []),
      ...(bust
        ? [{
            label:
              movedIn(bust).length > 1
                ? fill(t.tour.undoHand, { names: movedIn(bust).map((m) => nameOf(m.player_id)).join(', ') })
                : t.tour.undoBust,
            main: !rebuyOpen,
            go: () => onUndo(bust),
          }]
        : []),
    ]
  }

  return (
    <>
      <div className="flex flex-col items-center gap-0.5">
        <span className="text-[15px] text-text-secondary">{t.tour.pot}</span>
        <span ref={potRef} className="text-[40px] leading-[46px] font-bold tabular-nums text-accent">
          {cash(pot, t, state.currency)}
        </span>
        {paid.length > 0 && (
          <span className="flex flex-wrap justify-center gap-x-4 text-[17px] font-semibold tabular-nums">
            {paid.map((prize, i) => (
              <span key={i} aria-label={`${fill(t.tour.place, { n: i + 1 })}: ${cash(prize, t, state.currency)}`}>
                {MEDALS[i] ?? `${i + 1}.`} {cash(prize, t, state.currency)}
              </span>
            ))}
          </span>
        )}
      </div>

      <div className="rounded-xl bg-surface border border-border px-2 pt-3 pb-2">
        <div className="grid grid-cols-4 gap-x-1 gap-y-3">
          {order.map((p, i) => {
            const who = people.get(p.player_id)
            const on = open === p.player_id
            const can = p.out ? choices(p).length > 0 : contest
            return (
              <Fragment key={p.player_id}>
                <button
                  type="button"
                  aria-expanded={can ? on : undefined}
                  disabled={!can}
                  onClick={() => setOpen(on ? null : p.player_id)}
                  className="min-w-0 flex flex-col items-center enabled:active:scale-95 transition-transform"
                >
                  <span
                    ref={(el) => {
                      if (el) faces.current.set(p.player_id, el)
                      else faces.current.delete(p.player_id)
                    }}
                    className={`relative rounded-full border-2 p-[3px] ${on ? 'border-accent' : 'border-transparent'}`}
                  >
                    <PlayerAvatar
                      playerId={who?.avatarSeed ?? p.player_id}
                      imageUrl={who?.imageUrl}
                      name={who?.name}
                      size={56}
                      muted={p.out}
                    />
                    <span
                      key={p.entries}
                      aria-label={fill(t.tour.entriesN, { n: p.entries })}
                      className={`absolute -bottom-0.5 -end-0.5 min-w-6 h-6 px-1.5 rounded-full border-2 border-surface text-sm font-bold leading-5 text-center tabular-nums ${
                        p.out ? 'bg-border text-text-secondary' : 'bg-accent text-black'
                      }`}
                    >
                      {p.entries}
                    </span>
                  </span>
                  <span className={`w-full truncate text-center text-base ${p.out ? 'text-text-secondary' : ''}`}>{who?.name ?? ''}</span>
                  <span className={`text-[15px] leading-5 font-semibold tabular-nums ${p.out ? 'text-text-secondary' : 'text-accent'}`}>
                    {cash(p.entries * state.buy_in, t, state.currency)}
                  </span>
                  {p.out && (
                    <span className="text-sm text-text-secondary tabular-nums">
                      {p.place ? fill(t.tour.place, { n: ltr(p.place) }) : t.tour.out}
                    </span>
                  )}
                </button>
                {i === panelAfter && at >= 0 && (
                  <div className="col-span-4 home-reveal rounded-xl bg-bg p-2 flex flex-col gap-1" role="group" aria-label={nameOf(open!)}>
                    <div className="flex gap-2">
                      {choices(order[at]).map((c) => (
                        <button
                          key={c.label}
                          type="button"
                          onClick={() => {
                            // Closed first, so a second tap finds nothing to press.
                            setOpen(null)
                            c.go()
                          }}
                          className={`flex-1 min-w-0 min-h-[52px] px-2 rounded-[10px] text-[17px] font-semibold active:brightness-90 ${
                            c.main ? 'bg-accent text-black' : 'bg-surface-elevated border border-border'
                          }`}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                    {rebuyOpen && order[at].entries > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(null)
                          onRemoveEntry(order[at].player_id)
                        }}
                        className="min-h-11 text-[15px] text-text-secondary"
                      >
                        {t.tour.cancelEntry}
                      </button>
                    )}
                  </div>
                )}
              </Fragment>
            )
          })}
          {rebuyOpen && (
            <button
              type="button"
              aria-label={t.tour.addPlayer}
              onClick={onNewPlayer}
              className="flex flex-col items-center active:scale-95 transition-transform"
            >
              <span className="m-[5px] w-14 h-14 rounded-full border border-dashed border-[#5a5a5a] text-text-secondary flex items-center justify-center">
                <Icon name="plus" />
              </span>
            </button>
          )}
        </div>
        {playing.length > 2 && (
          <button
            type="button"
            onClick={() => {
              setOpen(null)
              onSeveral()
            }}
            className="mt-1 w-full min-h-11 text-[15px] font-medium text-accent"
          >
            {t.tour.several}
          </button>
        )}
      </div>
    </>
  )
}

/** "+₪100" leaves the face and lands in the pot, which gives a little jump. */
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
