'use client'

import { useState, type ReactNode } from 'react'
import { fill } from '@/lib/i18n/fill'
import { useLocale } from '@/lib/i18n/locale-context'
import { impact } from '@/lib/native/feedback'
import { PreflopChart } from '@/components/tools/preflop-chart'
import { RANK_LABELS } from '@/lib/poker/preflop-data'
import {
  ACTION_COLOR,
  SEATS,
  SEAT_LABELS,
  handKey,
  preflopAdvice,
  rankFace,
  seatsBefore,
  type Seat,
  type TableAction,
} from '@/lib/poker/preflop-table'

// Clockwise from the top, the way the action moves. Percent of the table box.
const SPOTS: Record<Seat, [number, number]> = {
  UTG: [50, 8],
  UTG1: [86, 22],
  LJ: [91, 50],
  HJ: [86, 78],
  CO: [50, 92],
  BTN: [14, 78],
  SB: [9, 50],
  BB: [14, 22],
}

/** `chart` shows the full 13×13 chart in place of the rank and suit buttons. */
export function PreflopTable({ chart }: { chart: boolean }) {
  const { t } = useLocale()
  const [seat, setSeat] = useState<Seat | null>(null)
  const [raised, setRaised] = useState(false)
  const [raiser, setRaiser] = useState<Seat | null>(null)
  const [ranks, setRanks] = useState<string[]>([])
  const [suitedPick, setSuitedPick] = useState<boolean | null>(null)

  const before = seat ? seatsBefore(seat) : []
  const isPair = ranks.length === 2 && ranks[0] === ranks[1]
  const suited = isPair ? false : suitedPick
  const actionName: Record<TableAction, string> = {
    raise: t.tools.raise,
    call: t.tools.call,
    fold: t.tools.fold,
  }

  function tapSeat(next: Seat) {
    void impact('light')
    // Your own seat again: get up, to sit anywhere else.
    if (next === seat) {
      setSeat(null)
      setRaised(false)
      setRaiser(null)
      return
    }
    // Someone raised: a seat before you is the one who did.
    if (raised && before.includes(next)) {
      setRaiser(next)
      return
    }
    const stillBefore = raiser !== null && seatsBefore(next).includes(raiser)
    setSeat(next)
    if (!stillBefore) setRaiser(null)
    // Folded round to the big blind, the hand is already over.
    setRaised(next === 'BB' || stillBefore)
  }

  /** Ready for the next hand, in the same seat. */
  function reset() {
    void impact('light')
    setRanks([])
    setSuitedPick(null)
    setRaiser(null)
    setRaised(seat === 'BB')
  }

  function pickRank(rank: string) {
    if (ranks.length === 2) {
      setRanks([rank])
      setSuitedPick(null)
    } else {
      setRanks([...ranks, rank])
    }
  }

  const hand = ranks.length === 2 && suited !== null ? handKey(ranks[0], ranks[1], suited) : null
  const knowsRaiser = !raised || raiser !== null
  const advice = seat && hand && knowsRaiser ? preflopAdvice(seat, raiser, hand) : null
  const prompt = !seat
    ? t.tools.preflopPickSeat
    : raised && !raiser
      ? t.tools.preflopWhoRaised
      : ranks.length < 2
        ? chart
          ? t.tools.preflopPickHand
          : t.tools.preflopPickCards
        : t.tools.preflopSuitedQuestion

  return (
    <div className="mx-auto w-full max-w-[400px]">
      <div dir="ltr" className="relative mx-auto h-[330px] w-full max-w-[360px]">
        {/* The same felt and gold rail as the game table */}
        <div className="absolute inset-x-[30px] inset-y-[26px] rounded-full p-1.5 bg-gradient-to-b from-[#caa85a] via-[#9a7c3a] to-[#6b5421] shadow-[0_8px_30px_rgba(0,0,0,0.5)]">
          <div className="h-full w-full rounded-full border border-black/40 bg-[radial-gradient(ellipse_at_50%_38%,#56565d_0%,#3a3a40_52%,#26262b_100%)] shadow-[inset_0_2px_22px_rgba(0,0,0,0.45)]" />
        </div>

        {SEATS.map((s) => {
          const didRaise = raised && s === raiser
          const look =
            s === seat
              ? 'bg-accent border-[#f0dc9c] text-black'
              : didRaise
                ? 'bg-[#14532d] border-positive text-text-primary'
                : before.includes(s)
                  ? raised && !raiser
                    ? 'bg-surface border-positive text-text-primary'
                    : 'bg-[#151515] border-[#37322a] text-[#8f8f94]'
                  : 'bg-surface border-[#9a7c3a] text-text-primary'
          return (
            <button
              key={s}
              type="button"
              onClick={() => tapSeat(s)}
              aria-pressed={s === seat}
              aria-label={
                didRaise
                  ? fill(t.tools.preflopRaisedLabel, { seat: SEAT_LABELS[s] })
                  : SEAT_LABELS[s]
              }
              className={`absolute z-10 h-[60px] w-[60px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 text-[15px] font-bold transition-colors ${look}`}
              style={{ left: `${SPOTS[s][0]}%`, top: `${SPOTS[s][1]}%` }}
            >
              {SEAT_LABELS[s]}
              {s === 'BTN' && (
                <span
                  aria-hidden
                  className="absolute -bottom-1.5 -right-2 h-6 w-6 rounded-full bg-white text-center text-sm leading-6 text-black"
                >
                  D
                </span>
              )}
            </button>
          )
        })}

        {seat && (ranks.length > 0 || raiser !== null) && (
          <button
            type="button"
            aria-label={t.tools.preflopReset}
            onClick={reset}
            className="absolute bottom-0 right-0 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface-elevated text-text-primary transition-transform active:scale-90"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
              aria-hidden
            >
              <path d="M4 4v6h6M4.6 15a8 8 0 1 0 1.2-8.2L4 10" />
            </svg>
          </button>
        )}

        <div
          aria-live="polite"
          className="pointer-events-none absolute inset-0 m-auto flex h-[190px] w-[176px] flex-col items-center justify-center gap-2.5 text-center"
        >
          {seat && (
            <div className="flex gap-1.5">
              {[0, 1].map((i) => (
                <PlayingCard
                  key={i}
                  rank={ranks[i]}
                  suit={suited === null ? null : suited || i === 0 ? '♠' : '♥'}
                />
              ))}
            </div>
          )}
          {advice ? (
            <>
              <span
                className={`rounded-[14px] border-2 px-5 py-1.5 text-[28px] font-extrabold leading-tight ${
                  advice.orElse ? 'border-dashed bg-bg' : 'text-black'
                }`}
                style={
                  advice.orElse
                    ? { borderColor: ACTION_COLOR[advice.action], color: ACTION_COLOR[advice.action] }
                    : { borderColor: ACTION_COLOR[advice.action], background: ACTION_COLOR[advice.action] }
                }
              >
                {actionName[advice.action]}
              </span>
              {advice.orElse && (
                <span dir="auto" className="text-[15px] leading-snug text-text-primary">
                  {fill(t.tools.preflopClose, { other: actionName[advice.orElse] })}
                </span>
              )}
            </>
          ) : (
            <span dir="auto" className="text-[15px] text-text-primary">
              {prompt}
            </span>
          )}
        </div>
      </div>

      {seat && (
        <div className="mt-3 flex flex-col gap-2.5">
          {before.length > 0 && seat !== 'BB' && (
            <div className="grid grid-cols-[1fr_84px_84px] items-center gap-2">
              <span className="text-base font-bold text-text-primary">{t.tools.preflopRaised}</span>
              <Choice
                on={!raised}
                onClick={() => {
                  setRaised(false)
                  setRaiser(null)
                }}
              >
                {t.tools.preflopNo}
              </Choice>
              <Choice on={raised} onClick={() => setRaised(true)}>
                {t.tools.preflopYes}
              </Choice>
            </div>
          )}

          {chart ? (
            <PreflopChart
              seat={seat}
              raiser={raiser}
              ready={knowsRaiser}
              hand={hand}
              onPick={(high, low, isSuited) => {
                setRanks([high, low])
                setSuitedPick(isSuited)
              }}
            />
          ) : (
            <>
              <div dir="ltr" className="grid grid-cols-7 gap-1.5">
                {RANK_LABELS.map((r) => (
                  <Choice key={r} on={ranks.includes(r)} onClick={() => pickRank(r)}>
                    {rankFace(r)}
                  </Choice>
                ))}
              </div>

              {/* A pair is always two different suits, so there is nothing to ask. */}
              {ranks.length === 2 && !isPair && (
                <div className="grid grid-cols-2 gap-2">
                  <Choice on={suited === true} onClick={() => setSuitedPick(true)}>
                    {t.tools.preflopSuited} <span dir="ltr">♠♠</span>
                  </Choice>
                  <Choice on={suited === false} onClick={() => setSuitedPick(false)}>
                    {t.tools.preflopOffsuit}{' '}
                    <span dir="ltr">
                      ♠<span className={suited === false ? 'text-[#a11212]' : 'text-red-400'}>♥</span>
                    </span>
                  </Choice>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

function PlayingCard({ rank, suit }: { rank?: string; suit: '♠' | '♥' | null }) {
  if (!rank) {
    return <span className="h-[60px] w-[44px] rounded-md border-2 border-dashed border-[#8a8a90]" />
  }
  return (
    <span
      className={`flex h-[60px] w-[44px] flex-col items-center justify-center rounded-md bg-[#f7f5ef] text-2xl font-extrabold leading-none ${
        suit === '♥' ? 'text-[#c22727]' : 'text-[#141414]'
      }`}
    >
      {rankFace(rank)}
      {suit && <span className="text-xl leading-none">{suit}</span>}
    </span>
  )
}

function Choice({
  on,
  onClick,
  children,
}: {
  on: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-[44px] rounded-[var(--radius-button)] border px-1 text-base font-bold transition-colors ${
        on ? 'border-accent bg-accent text-black' : 'border-border bg-surface-elevated text-text-primary'
      }`}
    >
      {children}
    </button>
  )
}
