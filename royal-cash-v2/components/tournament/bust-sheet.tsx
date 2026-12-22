'use client'

import { useState } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { fill } from '@/lib/i18n/fill'
import type { Outcome } from '@/hooks/use-tournament'
import type { BustItem } from '@/lib/db/tournaments'
import type { TournamentState } from '@/lib/tournament/types'
import { PlayerAvatar } from '@/components/games/player-avatar'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Button } from '@/components/ui/button'
import { cardClass, cash, errorText, ltr } from './bits'
import { PlayerGrid } from './player-grid'
import type { TourPlayer } from './tour-player'

const tall = 'min-h-14 rounded-xl text-[17px]'

/**
 * Who went out on this hand, and who buys back in. One tap for one player;
 * several at once are confirmed together, and come back together.
 */
export function BustSheet({
  onClose,
  state,
  people,
  rebuyOpen,
  onBust,
  onUndo,
}: {
  onClose: () => void
  state: TournamentState
  people: Map<string, TourPlayer>
  rebuyOpen: boolean
  onBust: (items: BustItem[]) => Promise<Outcome>
  onUndo: (commandId: string) => Promise<Outcome>
}) {
  const { t } = useLocale()
  const [picked, setPicked] = useState<string[]>([])
  /** Players of a group who are leaving; the rest of it buys back in. */
  const [leaving, setLeaving] = useState<Set<string>>(new Set())
  /** Null until asked; then those leaving, most chips first. */
  const [ranking, setRanking] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ commandId: string; items: BustItem[] } | null>(null)

  const nameOf = (id: string) => people.get(id)?.name ?? ''
  const playing = state.players.filter((p) => !p.out).map((p) => p.player_id)
  // Another phone may have recorded one of them meanwhile.
  const chosen = picked.filter((id) => playing.includes(id))
  const out = rebuyOpen ? chosen.filter((id) => leaving.has(id)) : chosen

  function pick(id: string) {
    setError('')
    if (chosen.includes(id)) return setPicked(chosen.filter((x) => x !== id))
    // Somebody has the chips.
    if (chosen.length + 1 >= playing.length) return setError(t.tour.keepOne)
    setPicked([...chosen, id])
  }

  async function send(items: BustItem[]) {
    if (busy) return
    setBusy(true)
    setError('')
    const { code, commandId } = await onBust(items)
    setBusy(false)
    if (code) return setError(errorText(t, code))
    setDone({ commandId, items })
  }

  const back = chosen.filter((id) => !out.includes(id)).map((id) => ({ player_id: id, rebuy: true }))
  const gone = (order: string[]) => order.map((id) => ({ player_id: id, rebuy: false }))
  const confirm = () => {
    setError('')
    if (out.length > 1) setRanking([])
    else void send([...back, ...gone(out)])
  }

  if (done) {
    return (
      <BottomSheet open onClose={onClose} title={t.tour.recorded}>
        <div className="flex flex-col gap-3">
          <div className={cardClass}>
            {done.items.map((i) => {
              const place = state.players.find((p) => p.player_id === i.player_id)?.place
              return (
                <div key={i.player_id} className="min-h-14 px-4 flex items-center gap-3 text-base">
                  <Face id={i.player_id} people={people} />
                  <span className="flex-1 min-w-0 truncate">{nameOf(i.player_id)}</span>
                  <span className={`tabular-nums ${i.rebuy ? 'font-semibold text-accent' : 'text-text-secondary'}`}>
                    {i.rebuy
                      ? fill(t.tour.rebuyFor, { amount: cash(state.buy_in, t, state.currency) })
                      : place
                        ? fill(t.tour.place, { n: ltr(place) })
                        : t.tour.leftIt}
                  </span>
                </div>
              )
            })}
          </div>
          {error && <Problem text={error} />}
          <Button fullWidth className={tall} onClick={onClose}>
            {t.tour.toClock}
          </Button>
          <button
            type="button"
            disabled={busy}
            className="min-h-11 text-base text-text-secondary disabled:opacity-40"
            onClick={async () => {
              setBusy(true)
              const { code } = await onUndo(done.commandId)
              setBusy(false)
              if (code) setError(errorText(t, code))
              else onClose()
            }}
          >
            {t.tour.undoAction}
          </button>
        </div>
      </BottomSheet>
    )
  }

  if (ranking) {
    const left = out.filter((id) => !ranking.includes(id))
    // The last one needs no tap.
    const full = left.length === 1 && ranking.length > 0 ? [...ranking, left[0]] : ranking
    const best = playing.length - out.length + 1
    return (
      <BottomSheet open onClose={onClose} title={t.tour.moreChips}>
        <div className="flex flex-col gap-3">
          <div className={cardClass}>
            {out.map((id) => {
              const at = full.indexOf(id)
              return (
                <button
                  key={id}
                  type="button"
                  disabled={busy}
                  aria-pressed={at >= 0}
                  onClick={() => setRanking(full.length === out.length ? [id] : ranking.includes(id) ? ranking.filter((x) => x !== id) : [...ranking, id])}
                  className={`w-full min-h-[60px] px-4 flex items-center gap-3 text-base text-start ${at === 0 ? 'bg-accent/15 text-accent font-semibold' : ''}`}
                >
                  <Face id={id} people={people} />
                  <span className="flex-1 min-w-0 truncate">{nameOf(id)}</span>
                  {at >= 0 && (
                    <span className="tabular-nums">{fill(t.tour.place, { n: ltr(best + at) })}</span>
                  )}
                </button>
              )
            })}
          </div>
          {error && <Problem text={error} />}
          <Button
            fullWidth
            className={tall}
            disabled={busy || full.length < out.length}
            onClick={() => send([...back, ...gone([...full].reverse())])}
          >
            {t.tour.confirm}
          </Button>
          <button type="button" className="min-h-11 text-base text-text-secondary" onClick={() => setRanking(null)}>
            {t.tour.back}
          </button>
        </div>
      </BottomSheet>
    )
  }

  const one = chosen.length === 1 ? chosen[0] : null
  return (
    <BottomSheet open onClose={onClose} title={t.tour.whoOut}>
      <div className="flex flex-col gap-4">
        <PlayerGrid ids={playing} people={people} selected={chosen} disabled={busy} onPick={pick} />

        {rebuyOpen && chosen.length > 1 && (
          <div className={cardClass}>
            {chosen.map((id) => (
              <div key={id} className="min-h-[60px] ps-4 pe-2 flex items-center gap-3">
                <span className="flex-1 min-w-0 truncate text-base font-semibold">{nameOf(id)}</span>
                <div role="radiogroup" aria-label={nameOf(id)} className="flex rounded-[10px] bg-bg p-[3px]">
                  {[false, true].map((leaves) => {
                    const on = leaving.has(id) === leaves
                    return (
                      <button
                        key={String(leaves)}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        disabled={busy}
                        onClick={() =>
                          setLeaving((prev) => {
                            const next = new Set(prev)
                            if (leaves) next.add(id)
                            else next.delete(id)
                            return next
                          })
                        }
                        className={`w-[88px] h-11 rounded-lg text-base transition-colors ${
                          on ? (leaves ? 'bg-border font-semibold' : 'bg-accent font-semibold text-black') : 'text-text-secondary'
                        }`}
                      >
                        {leaves ? t.tour.leftIt : t.tour.rebuy}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {error && <Problem text={error} />}

        {chosen.length > 0 && (
          <div className="flex flex-col gap-2">
            {one && rebuyOpen ? (
              <>
                <Button fullWidth className={tall} disabled={busy} onClick={() => send([{ player_id: one, rebuy: true }])}>
                  {fill(t.tour.rebuyFor, { amount: cash(state.buy_in, t, state.currency) })}
                </Button>
                <Button
                  fullWidth
                  variant="secondary"
                  className={tall}
                  disabled={busy}
                  onClick={() => send([{ player_id: one, rebuy: false }])}
                >
                  {t.tour.leaves}
                </Button>
              </>
            ) : (
              <Button fullWidth className={tall} disabled={busy} onClick={confirm}>
                {one ? fill(t.tour.leavesNamed, { name: nameOf(one) }) : t.tour.confirm}
              </Button>
            )}
          </div>
        )}
        <button type="button" className="min-h-11 text-base text-text-secondary" onClick={onClose}>
          {t.common.cancel}
        </button>
      </div>
    </BottomSheet>
  )
}

/** One player left: did they win, or was the last one out a mistake? */
export function WinnerSheet({
  onClose,
  winner,
  onConfirm,
  onUndo,
}: {
  onClose: () => void
  winner: TourPlayer | undefined
  onConfirm: () => Promise<Outcome>
  onUndo: () => Promise<Outcome>
}) {
  const { t } = useLocale()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (action: () => Promise<Outcome>) => {
    setBusy(true)
    setError('')
    const { code } = await action()
    setBusy(false)
    if (code) setError(errorText(t, code))
  }
  return (
    <BottomSheet open onClose={onClose}>
      <div className="flex flex-col items-center gap-4 pt-2">
        <span className="rounded-full border-[3px] border-accent p-1">
          <PlayerAvatar playerId={winner?.avatarSeed ?? ''} imageUrl={winner?.imageUrl} name={winner?.name} size={104} />
        </span>
        <h2 className="text-[26px] font-bold">{fill(t.tour.isWinner, { name: winner?.name ?? '' })}</h2>
        {error && <Problem text={error} />}
        <Button fullWidth className={tall} disabled={busy} onClick={() => run(onConfirm)}>
          {t.tour.confirm}
        </Button>
        <button
          type="button"
          disabled={busy}
          onClick={() => run(onUndo)}
          className="min-h-11 text-base text-text-secondary disabled:opacity-40"
        >
          {t.tour.undoLastBust}
        </button>
      </div>
    </BottomSheet>
  )
}

function Face({ id, people }: { id: string; people: Map<string, TourPlayer> }) {
  const p = people.get(id)
  return <PlayerAvatar playerId={p?.avatarSeed ?? id} imageUrl={p?.imageUrl} name={p?.name} size={34} />
}

const Problem = ({ text }: { text: string }) => (
  <p role="alert" className="text-[15px] text-warning text-center">
    {text}
  </p>
)
