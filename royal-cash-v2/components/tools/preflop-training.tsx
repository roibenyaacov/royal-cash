'use client'

import { useState } from 'react'
import { fill } from '@/lib/i18n/fill'
import { useLocale } from '@/lib/i18n/locale-context'
import { impact } from '@/lib/native/feedback'
import { Button } from '@/components/ui/button'
import { PreflopFelt, PreflopVerdict } from '@/components/tools/preflop-felt'
import { isRight, newDrill } from '@/lib/poker/preflop-drill'
import {
  ACTION_COLOR,
  SEAT_LABELS,
  tableActions,
  type TableAction,
} from '@/lib/poker/preflop-table'

/** Random situations, one after the other: answer, see if it was right, next. */
export function PreflopTraining() {
  const { t } = useLocale()
  const [drill, setDrill] = useState(() => newDrill())
  const [answer, setAnswer] = useState<TableAction | null>(null)
  const [score, setScore] = useState({ right: 0, asked: 0 })

  const actionName: Record<TableAction, string> = {
    raise: t.tools.raise,
    call: t.tools.call,
    check: t.tools.check,
    fold: t.tools.fold,
  }
  const right = answer !== null && isRight(drill.advice, answer)

  function choose(action: TableAction) {
    if (answer) return
    void impact('light')
    setAnswer(action)
    setScore((s) => ({
      right: s.right + (isRight(drill.advice, action) ? 1 : 0),
      asked: s.asked + 1,
    }))
  }

  function next() {
    setDrill(newDrill())
    setAnswer(null)
  }

  return (
    <div className="mx-auto w-full max-w-[400px]">
      <PreflopFelt
        seat={drill.seat}
        raiser={drill.raiser}
        ranks={[drill.high, drill.low]}
        suited={drill.suited}
      >
        {answer ? (
          <PreflopVerdict advice={drill.advice} />
        ) : (
          <span dir="auto" className="text-[17px] font-bold text-text-primary">
            {drill.raiser
              ? fill(t.tools.preflopRaisedLabel, { seat: SEAT_LABELS[drill.raiser] })
              : drill.seat === 'UTG'
                ? t.tools.preflopYouOpen
                : drill.seat === 'BB'
                  ? t.tools.preflopNobodyRaised
                  : t.tools.preflopAllFolded}
          </span>
        )}
      </PreflopFelt>

      <div className="mt-3 flex flex-col gap-3">
        <p
          aria-live="polite"
          className={`text-center text-lg font-bold ${
            !answer ? 'text-text-primary' : right ? 'text-positive' : 'text-negative'
          }`}
        >
          {!answer ? t.tools.preflopWhatNow : right ? t.tools.preflopRight : t.tools.preflopWrong}
        </p>

        <div className="grid auto-cols-fr grid-flow-col gap-2">
          {tableActions(drill.seat, drill.raiser).map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={a === answer}
              disabled={answer !== null}
              onClick={() => choose(a)}
              className={`min-h-[56px] rounded-[var(--radius-button)] text-lg font-extrabold text-black transition-opacity active:brightness-90 ${
                answer && a !== answer ? 'opacity-30' : ''
              }`}
              style={{ background: ACTION_COLOR[a] }}
            >
              {actionName[a]}
            </button>
          ))}
        </div>

        {answer && (
          <Button size="lg" fullWidth onClick={next}>
            {t.tools.preflopNext}
          </Button>
        )}

        {score.asked > 0 && (
          <p className="text-center text-base text-text-secondary">
            {fill(t.tools.preflopScore, score)}
          </p>
        )}
      </div>
    </div>
  )
}
