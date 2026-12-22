'use client'

import { useState } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import type { Outcome } from '@/hooks/use-tournament'
import { chipSplit, evenSplit, leftToSplit, MAX_BY_CHIPS, setAmount } from '@/lib/tournament/deal'
import type { TournamentDeal, TournamentState } from '@/lib/tournament/types'
import { PlayerAvatar } from '@/components/games/player-avatar'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Button } from '@/components/ui/button'
import { cardClass, cash, errorText, Segments, thousands } from './bits'
import { RankList, withLast } from './rank-list'
import type { TourPlayer } from './tour-player'

const tall = 'min-h-14 rounded-xl text-[17px]'
const box =
  'h-11 rounded-[10px] bg-bg border border-border text-center text-base font-semibold tabular-nums focus:outline-none focus:border-accent'
const digits = (s: string) => parseInt(s.replace(/\D/g, '').slice(0, 9), 10) || 0

/** Ending it now: somebody won, or those still in split what is left. */
export function EndSheet({
  onClose,
  state,
  people,
  onWinner,
  onDeal,
}: {
  onClose: () => void
  state: TournamentState
  people: Map<string, TourPlayer>
  /** Everyone still in, best first. */
  onWinner: (order: string[]) => void
  onDeal: (deal: TournamentDeal) => Promise<Outcome>
}) {
  const { t } = useLocale()
  const [how, setHow] = useState<'winner' | 'split'>('winner')
  const [ranking, setRanking] = useState<string[]>([])
  const [by, setBy] = useState<'even' | 'chips'>('even')
  const [chips, setChips] = useState<Record<string, number>>({})
  /** Amounts set by hand, in the order they were set. */
  const [hand, setHand] = useState<{ index: number; value: number }[]>([])
  const [winner, setWinner] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const left = state.players.filter((p) => !p.out)
  const ids = left.map((p) => p.player_id)
  const nameOf = (id: string) => people.get(id)?.name ?? ''
  const full = withLast(ids, ranking)

  const total = leftToSplit(state.prizes, ids.length)
  const symbol = t.currency[state.currency] ?? '₪'
  // Every chip is on somebody's stack, so the last count fills itself in.
  const typed = ids.filter((id) => chips[id] != null)
  const missing = state.entries * state.starting_stack - typed.reduce((s, id) => s + chips[id], 0)
  const stacks = ids.map((id) => chips[id] ?? (typed.length === ids.length - 1 ? Math.max(0, missing) : 0))
  const counted = by === 'even' || stacks.every((c) => c > 0)
  const amounts = counted
    ? hand.reduce(
        (list, h, i) => setAmount(list, h.index, h.value, total, hand.slice(0, i).map((x) => x.index)),
        by === 'even' ? evenSplit(total, ids.length) : chipSplit(stacks, state.prizes),
      )
    : null

  async function agree() {
    if (!amounts || busy) return
    setBusy(true)
    setError('')
    const { code } = await onDeal({
      prizes: ids.map((id, i) => ({ player_id: id, amount: amounts[i] })),
      winner_id: winner,
    })
    setBusy(false)
    if (code) setError(errorText(t, code))
  }

  return (
    <BottomSheet open onClose={onClose} title={t.tour.deal.title}>
      <div className="flex flex-col gap-4">
        <Segments
          label={t.tour.deal.title}
          value={how}
          onChange={setHow}
          options={[
            ['winner', t.tour.deal.hasWinner],
            ['split', t.tour.deal.split],
          ]}
        />

        {how === 'winner' ? (
          <>
            <h3 className="text-base font-semibold">{t.tour.deal.inOrder}</h3>
            <RankList ids={ids} people={people} ranking={ranking} best={1} onChange={setRanking} />
            <Button fullWidth className={tall} disabled={full.length < ids.length} onClick={() => onWinner(full)}>
              {t.tour.confirm}
            </Button>
          </>
        ) : (
          <>
            {ids.length <= MAX_BY_CHIPS && (
              <Segments
                label={t.tour.deal.split}
                value={by}
                onChange={(v) => {
                  setBy(v)
                  setHand([])
                }}
                options={[
                  ['even', t.tour.deal.even],
                  ['chips', t.tour.deal.byChips],
                ]}
              />
            )}
            <div className="flex items-baseline justify-between text-base">
              <span className="font-semibold">{t.tour.deal.toSplit}</span>
              <span className="text-lg font-bold tabular-nums text-accent">{cash(total, t, state.currency)}</span>
            </div>
            <div className={cardClass}>
              {by === 'chips' && (
                <div className="min-h-10 px-3 flex items-center gap-2 text-sm text-text-secondary text-center">
                  <span className="flex-1" />
                  <span className="w-[88px]">{t.tour.deal.chips}</span>
                  <span className="w-[84px]">{t.tour.deal.gets}</span>
                </div>
              )}
              {ids.map((id, i) => {
                const p = people.get(id)
                return (
                  <div key={id} className="min-h-[60px] px-3 flex items-center gap-2">
                    {/* On the narrowest phones the name needs the room more. */}
                    <span className={by === 'chips' ? 'max-[359px]:hidden' : ''}>
                      <PlayerAvatar playerId={p?.avatarSeed ?? id} imageUrl={p?.imageUrl} name={p?.name} size={34} />
                    </span>
                    <span className="flex-1 min-w-0 truncate text-base font-semibold">{nameOf(id)}</span>
                    {by === 'chips' && (
                      <input
                        aria-label={`${nameOf(id)}: ${t.tour.deal.chips}`}
                        dir="ltr"
                        inputMode="numeric"
                        placeholder="0"
                        value={stacks[i] ? thousands(stacks[i]) : ''}
                        onChange={(e) => {
                          const value = digits(e.target.value)
                          setHand([])
                          setChips((prev) => {
                            const next = { ...prev }
                            if (value) next[id] = value
                            else delete next[id]
                            return next
                          })
                        }}
                        className={`w-[88px] ${box}`}
                      />
                    )}
                    <input
                      aria-label={`${nameOf(id)}: ${t.tour.deal.gets}`}
                      dir="ltr"
                      inputMode="numeric"
                      disabled={!amounts}
                      value={amounts ? `${symbol}${thousands(amounts[i])}` : '–'}
                      onChange={(e) => {
                        const value = digits(e.target.value)
                        setHand((prev) => [...prev.filter((h) => h.index !== i), { index: i, value }])
                      }}
                      className={`w-[84px] text-accent disabled:text-text-secondary ${box}`}
                    />
                  </div>
                )
              })}
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="text-base font-semibold">{t.tour.deal.winner}</h3>
              <div role="radiogroup" aria-label={t.tour.deal.winner} className="flex flex-wrap gap-2">
                {[null, ...ids].map((id) => (
                  <button
                    key={id ?? ''}
                    type="button"
                    role="radio"
                    aria-checked={winner === id}
                    onClick={() => setWinner(id)}
                    className={`min-h-11 px-4 rounded-full border text-base ${
                      winner === id ? 'bg-accent/15 border-accent text-accent font-semibold' : 'bg-surface-elevated border-border'
                    }`}
                  >
                    {id ? nameOf(id) : t.tour.deal.noWinner}
                  </button>
                ))}
              </div>
            </div>
            {error && (
              <p role="alert" className="text-[15px] text-warning text-center">
                {error}
              </p>
            )}
            <Button fullWidth className={tall} disabled={!amounts || busy} onClick={() => void agree()}>
              {t.tour.deal.agreed}
            </Button>
          </>
        )}
      </div>
    </BottomSheet>
  )
}
