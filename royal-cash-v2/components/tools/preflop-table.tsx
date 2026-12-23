'use client'

import { useState, type ReactNode } from 'react'
import { fill } from '@/lib/i18n/fill'
import { useLocale } from '@/lib/i18n/locale-context'
import { impact } from '@/lib/native/feedback'
import { RANK_LABELS } from '@/lib/poker/preflop-data'
import {
  SEATS,
  SEAT_LABELS,
  handKey,
  preflopAdvice,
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

const COLOR: Record<TableAction, string> = {
  raise: 'var(--color-positive)',
  call: '#facc15',
  fold: '#c4c4c8',
}

const face = (rank: string) => (rank === 'T' ? '10' : rank)

export function PreflopTable() {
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

  function pickSeat(next: Seat) {
    void impact('light')
    const stillBefore = raiser !== null && seatsBefore(next).includes(raiser)
    setSeat(next)
    if (!stillBefore) setRaiser(null)
    // Folded round to the big blind, the hand is already over.
    setRaised(next === 'BB' || stillBefore)
  }

  function pickRank(rank: string) {
    if (ranks.length === 2) {
      setRanks([rank])
      setSuitedPick(null)
    } else {
      setRanks([...ranks, rank])
    }
  }

  const ready =
    seat !== null && (!raised || raiser !== null) && ranks.length === 2 && suited !== null
  const advice = ready
    ? preflopAdvice(seat, raised ? raiser : null, handKey(ranks[0], ranks[1], suited))
    : null
  const prompt = !seat
    ? t.tools.preflopPickSeat
    : raised && !raiser
      ? t.tools.preflopWhoRaised
      : ranks.length < 2
        ? t.tools.preflopPickCards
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
                  ? 'bg-[#151515] border-[#37322a] text-[#8f8f94]'
                  : 'bg-surface border-[#9a7c3a] text-text-primary'
          return (
            <button
              key={s}
              type="button"
              onClick={() => pickSeat(s)}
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
                    ? { borderColor: COLOR[advice.action], color: COLOR[advice.action] }
                    : { borderColor: COLOR[advice.action], background: COLOR[advice.action] }
                }
              >
                {advice.orElse ? t.tools.preflopClose : actionName[advice.action]}
              </span>
              {advice.orElse && (
                <span dir="auto" className="text-[15px] leading-snug text-text-primary">
                  {fill(t.tools.preflopLean, {
                    action: actionName[advice.action],
                    other: actionName[advice.orElse],
                  })}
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
          {before.length > 0 && (
            <div className="grid grid-cols-[1fr_84px_84px] items-center gap-2">
              <span className="text-base font-bold text-text-primary">{t.tools.preflopRaised}</span>
              <Choice
                on={!raised}
                disabled={seat === 'BB'}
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

          {raised && (
            <div dir="ltr" className="flex flex-wrap gap-1.5">
              {before.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={s === raiser}
                  onClick={() => setRaiser(s)}
                  className={`min-h-[44px] flex-[1_0_76px] rounded-[var(--radius-button)] border text-[15px] font-bold transition-colors ${
                    s === raiser
                      ? 'border-positive bg-[#14532d] text-text-primary'
                      : 'border-border bg-surface-elevated text-text-primary'
                  }`}
                >
                  {SEAT_LABELS[s]}
                </button>
              ))}
            </div>
          )}

          <div dir="ltr" className="grid grid-cols-7 gap-1.5">
            {RANK_LABELS.map((r) => (
              <Choice key={r} on={ranks.includes(r)} onClick={() => pickRank(r)}>
                {face(r)}
              </Choice>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Choice on={suited === true} disabled={isPair} onClick={() => setSuitedPick(true)}>
              {t.tools.preflopSuited} <span dir="ltr">♠♠</span>
            </Choice>
            <Choice on={suited === false} disabled={isPair} onClick={() => setSuitedPick(false)}>
              {t.tools.preflopOffsuit}{' '}
              <span dir="ltr">
                ♠<span className={suited === false ? 'text-[#a11212]' : 'text-red-400'}>♥</span>
              </span>
            </Choice>
          </div>

          <p className="text-center text-sm text-text-secondary">
            {fill(t.tools.preflopAssumes, { size: (raised ? raiser : seat) === 'SB' ? '3' : '2.5' })}
          </p>
        </div>
      )}

      <p className="mt-3 text-center text-sm text-text-secondary">
        {t.tools.preflopStudy} {t.tools.preflopSource}{' '}
        <a
          href="https://gtomax.ai/free-poker-rta-charts/"
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          GTO MAX
        </a>
      </p>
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
      {face(rank)}
      {suit && <span className="text-xl leading-none">{suit}</span>}
    </span>
  )
}

function Choice({
  on,
  disabled,
  onClick,
  children,
}: {
  on: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={`min-h-[44px] rounded-[var(--radius-button)] border px-1 text-base font-bold transition-colors disabled:opacity-40 ${
        on ? 'border-accent bg-accent text-black' : 'border-border bg-surface-elevated text-text-primary'
      }`}
    >
      {children}
    </button>
  )
}
