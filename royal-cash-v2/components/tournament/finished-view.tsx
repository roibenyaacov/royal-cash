'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale } from '@/lib/i18n/locale-context'
import { createClient } from '@/lib/supabase/client'
import { addExpenseAction, deleteExpenseAction, finalizeGameAction, updateExpenseAction } from '@/app/actions/games'
import { rememberHomeGroup } from '@/components/home/group-chips'
import { closeTournamentAction } from '@/app/actions/tournaments'
import { useGameRealtime } from '@/hooks/use-game-realtime'
import type { Outcome } from '@/hooks/use-tournament'
import { awaitsOthers } from '@/lib/calculations/night'
import { getGameExpensesWithParticipants } from '@/lib/db/expenses'
import { getNight } from '@/lib/db/night'
import type { Expense, ExpenseParticipant } from '@/lib/domain/types'
import { saveAndShare } from '@/lib/native/save-and-share'
import { settleTournament, tournamentText } from '@/lib/tournament/results'
import type { TournamentEvent, TournamentState } from '@/lib/tournament/types'
import { ExpenseSheet } from '@/components/expenses/expense-sheet'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { errorText } from './bits'
import { TournamentResults } from './tournament-results'
import type { TourPlayer } from './tour-player'

/** The tournament is over and not saved yet: expenses go in, and it is saved. */
export function FinishedView({
  state,
  events,
  people,
  onFix,
}: {
  state: TournamentState
  events: TournamentEvent[]
  people: Map<string, TourPlayer>
  /** Back to the question of who won, or to the table when they split. */
  onFix: () => Promise<Outcome>
}) {
  const { t, locale } = useLocale()
  const router = useRouter()
  const { game_id: gameId, group_id: groupId, date, currency } = state
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [shares, setShares] = useState<ExpenseParticipant[]>([])
  /**
   * How it ends: on its own, as the evening's last game, or with others still
   * going. Null until known: what is saved depends on it, so the buttons wait.
   */
  const [ending, setEnding] = useState<'alone' | 'last' | 'waits' | null>(null)
  const joins = ending === 'last' || ending === 'waits'
  const [sheet, setSheet] = useState<'new' | string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    const supabase = createClient()
    const [money, night] = await Promise.all([
      getGameExpensesWithParticipants(supabase, gameId),
      getNight(supabase, { group_id: groupId, date, currency }),
    ])
    // Another phone saved it: the page moves on to the saved results.
    if (night.some((g) => g.id === gameId && g.stage === 'closed')) return router.refresh()
    setExpenses(money.expenses)
    setShares(money.participants)
    setEnding(awaitsOthers(night, gameId) ? 'waits' : night.some((g) => g.id !== gameId) ? 'last' : 'alone')
  }, [gameId, groupId, date, currency, router])
  const poll = useCallback(() => {
    refresh().catch((err) => console.error('Failed to read the expenses:', err))
  }, [refresh])
  useGameRealtime(gameId, poll)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    poll()
    window.scrollTo(0, 0)
  }, [poll])

  const { transfers, errors } = settleTournament(state, expenses, shares)
  const names = new Map([...people.values()].map((p) => [p.id, p.name]))
  const seated = state.players.map((p) => ({ id: p.player_id, display_name: people.get(p.player_id)?.name ?? '' }))
  const editing = expenses.find((e) => e.id === sheet)

  async function change(run: () => Promise<unknown>, failed: string) {
    setSheet(null)
    setError('')
    try {
      await run()
      await refresh()
    } catch (err) {
      console.error('Failed to change an expense:', err)
      setError(failed)
    }
  }

  async function save(): Promise<boolean> {
    setBusy(true)
    setError('')
    try {
      await closeTournamentAction(gameId)
      if (ending === 'waits') {
        rememberHomeGroup(groupId)
        router.push('/groups')
        return true
      }
      if (ending === 'last') {
        router.replace(`/groups/${groupId}/games/${gameId}/evening`)
        return true
      }
      if ((await finalizeGameAction(gameId, groupId)) === 'waits') {
        // A table opened meanwhile: the evening goes on.
        rememberHomeGroup(groupId)
        router.push('/groups')
        return false
      }
      router.push(`/groups/${groupId}`)
      return true
    } catch (err) {
      console.error('Failed to save the tournament:', err)
      setError(t.tour.errors.save_failed)
      setBusy(false)
      return false
    }
  }

  const waiting = busy || ending == null || errors.length > 0
  const tall = 'min-h-14 rounded-xl'
  return (
    <>
      <PageHeader title={t.tour.results} showBack />
      <TournamentResults
        state={state}
        events={events}
        people={people}
        expenses={expenses}
        transfers={joins || ending == null ? null : transfers}
        onExpense={busy ? undefined : setSheet}
        onAddExpense={busy ? undefined : () => setSheet('new')}
      >
        {error && (
          <p role="alert" className="text-[15px] text-negative text-center">
            {error}
          </p>
        )}
        {joins ? (
          <Button fullWidth size="lg" className={tall} disabled={waiting} onClick={() => void save()}>
            {busy ? t.tour.saving : ending === 'waits' ? t.tour.closeTournament : t.tour.toEvening}
          </Button>
        ) : (
          <>
            <Button
              fullWidth
              size="lg"
              className={tall}
              disabled={waiting}
              onClick={() => void saveAndShare(tournamentText(state, transfers, names, locale), t.tour.results, save)}
            >
              {busy ? t.tour.saving : t.tour.saveAndShare}
            </Button>
            <Button variant="secondary" fullWidth size="lg" className={tall} disabled={waiting} onClick={() => void save()}>
              {t.tour.saveOnly}
            </Button>
          </>
        )}
        <button
          type="button"
          disabled={busy}
          className="min-h-11 text-base text-text-secondary disabled:opacity-40"
          onClick={async () => {
            setBusy(true)
            const { code } = await onFix()
            setBusy(false)
            if (code) setError(errorText(t, code))
          }}
        >
          {state.deal ? t.tour.deal.undo : t.tour.fixLastBust}
        </button>
      </TournamentResults>

      <ExpenseSheet
        open={sheet != null}
        onClose={() => setSheet(null)}
        players={seated}
        currency={currency}
        editing={editing ? { expense: editing, participants: shares.filter((s) => s.expense_id === editing.id) } : null}
        onSubmit={(...args) => void change(() => addExpenseAction(gameId, ...args), t.expenses.editFailed)}
        onUpdate={(...args) => void change(() => updateExpenseAction(gameId, ...args), t.expenses.editFailed)}
        onDelete={(id) => void change(() => deleteExpenseAction(gameId, id), t.expenses.deleteFailed)}
      />
    </>
  )
}
