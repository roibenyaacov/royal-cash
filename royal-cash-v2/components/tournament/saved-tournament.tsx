'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale } from '@/lib/i18n/locale-context'
import { finalizeGameAction, reopenGameAction } from '@/app/actions/games'
import type { SettlementTransfer } from '@/lib/calculations/settlement'
import type { Expense } from '@/lib/domain/types'
import { saveAndShare, shareToGroup } from '@/lib/native/save-and-share'
import { tournamentText } from '@/lib/tournament/results'
import type { TournamentEvent, TournamentState } from '@/lib/tournament/types'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { ConfirmSheet } from '@/components/ui/confirm-sheet'
import { BackToEvening } from './evening-card'
import { TournamentResults } from './tournament-results'
import type { TourPlayer } from './tour-player'

/** A tournament from the group's history. */
export function SavedTournament({
  state,
  events,
  players,
  expenses,
  transfers,
  finalized,
  inEvening,
  waiting,
}: {
  state: TournamentState
  events: TournamentEvent[]
  players: TourPlayer[]
  expenses: Expense[]
  transfers: SettlementTransfer[]
  finalized: boolean
  /** Its transfers are part of the evening's summary. */
  inEvening: boolean
  /** Another game of the evening is still going: nothing to settle or send yet. */
  waiting: boolean
}) {
  const { t, locale } = useLocale()
  const router = useRouter()
  const { game_id: gameId, group_id: groupId } = state
  const people = useMemo(() => new Map(players.map((p) => [p.id, p])), [players])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [asking, setAsking] = useState(false)
  const text = () => tournamentText(state, transfers, new Map(players.map((p) => [p.id, p.name])), locale)

  async function run(action: () => Promise<unknown>, then: string, failed: string): Promise<boolean> {
    setBusy(true)
    setError('')
    try {
      await action()
      router.push(then)
      return true
    } catch (err) {
      console.error('Failed:', err)
      setError(failed)
      setBusy(false)
      return false
    }
  }
  async function save(): Promise<boolean> {
    setBusy(true)
    setError('')
    try {
      const saved = (await finalizeGameAction(gameId, groupId)) === 'saved'
      if (saved) router.push(`/groups/${groupId}`)
      else {
        // A table opened meanwhile: the page comes back without the transfers.
        setBusy(false)
        router.refresh()
      }
      return saved
    } catch (err) {
      console.error('Failed to save the tournament:', err)
      setError(t.tour.errors.save_failed)
      setBusy(false)
      return false
    }
  }
  const edit = async () => {
    await run(() => reopenGameAction(gameId), `/groups/${groupId}/games/${gameId}`, t.results.reopenFailed)
  }
  const tall = 'min-h-14 rounded-xl'

  return (
    <>
      <PageHeader title={t.tour.results} showBack />
      <TournamentResults
        state={state}
        events={events}
        people={people}
        expenses={expenses}
        transfers={inEvening || waiting ? null : transfers}
      >
        {error && (
          <p role="alert" className="text-[15px] text-negative text-center">
            {error}
          </p>
        )}
        {waiting ? (
          <BackToEvening groupId={groupId} disabled={busy} />
        ) : inEvening ? (
          <Button fullWidth size="lg" className={tall} disabled={busy} onClick={() => router.push(`/groups/${groupId}/games/${gameId}/evening`)}>
            {t.tour.evening}
          </Button>
        ) : finalized ? (
          <Button fullWidth size="lg" className={tall} disabled={busy} onClick={() => void shareToGroup(text(), t.tour.results)}>
            {t.tour.share}
          </Button>
        ) : (
          <>
            <Button fullWidth size="lg" className={tall} disabled={busy} onClick={() => void saveAndShare(text(), t.tour.results, save)}>
              {busy ? t.tour.saving : t.tour.saveAndShare}
            </Button>
            <Button variant="secondary" fullWidth size="lg" className={tall} disabled={busy} onClick={() => void save()}>
              {t.tour.saveOnly}
            </Button>
          </>
        )}
        <button
          type="button"
          disabled={busy}
          className="min-h-11 text-base text-text-secondary disabled:opacity-40"
          onClick={() => (finalized ? setAsking(true) : void edit())}
        >
          {t.tour.editResults}
        </button>
      </TournamentResults>
      <ConfirmSheet
        open={asking}
        onClose={() => setAsking(false)}
        title={t.results.reopenFinalizedTitle}
        message={t.results.reopenFinalizedWarning}
        confirmLabel={t.results.reopenFinalizedConfirm}
        cancelLabel={t.common.cancel}
        onConfirm={edit}
      />
    </>
  )
}
