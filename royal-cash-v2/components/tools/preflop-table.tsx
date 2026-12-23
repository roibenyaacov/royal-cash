'use client'

import { useState, type ReactNode } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { impact } from '@/lib/native/feedback'
import { PreflopChart } from '@/components/tools/preflop-chart'
import { PreflopFelt, PreflopVerdict } from '@/components/tools/preflop-felt'
import { RANK_LABELS } from '@/lib/poker/preflop-data'
import {
  handKey,
  preflopAdvice,
  rankFace,
  seatsBefore,
  type Seat,
} from '@/lib/poker/preflop-table'

/** `chart` shows every hand at once in place of the rank and suit buttons. */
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
  // The chart shows one kind at a time, starting with suited.
  const chartSuited = suitedPick ?? true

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
    if (ranks.length === 1) {
      setRanks([...ranks, rank])
    } else {
      setRanks([rank])
      setSuitedPick(null)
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
      <PreflopFelt
        seat={seat}
        raiser={raiser}
        asksRaiser={raised && !raiser}
        ranks={ranks}
        suited={suited}
        onSeat={tapSeat}
        low={chart}
        corner={
          seat &&
          (ranks.length > 0 || raiser !== null) && (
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
          )
        }
      >
        {advice ? (
          <PreflopVerdict advice={advice} />
        ) : (
          <span dir="auto" className="text-[15px] text-text-primary">
            {prompt}
          </span>
        )}
      </PreflopFelt>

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
            <>
              <SuitChoice suited={chartSuited} onPick={setSuitedPick} />
              <PreflopChart
                seat={seat}
                raiser={raiser}
                ready={knowsRaiser}
                suited={chartSuited}
                hand={hand}
                onPick={(high, low) => {
                  setRanks([high, low])
                  setSuitedPick(chartSuited)
                }}
              />
            </>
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
                <SuitChoice suited={suited} onPick={setSuitedPick} />
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

function SuitChoice({
  suited,
  onPick,
}: {
  suited: boolean | null
  onPick: (suited: boolean) => void
}) {
  const { t } = useLocale()

  return (
    <div className="grid grid-cols-2 gap-2">
      <Choice on={suited === true} onClick={() => onPick(true)}>
        {t.tools.preflopSuited} <span dir="ltr">♠♠</span>
      </Choice>
      <Choice on={suited === false} onClick={() => onPick(false)}>
        {t.tools.preflopOffsuit}{' '}
        <span dir="ltr">
          ♠<span className={suited === false ? 'text-[#a11212]' : 'text-red-400'}>♥</span>
        </span>
      </Choice>
    </div>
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
