'use client'

import { useState, useMemo, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale } from '@/lib/i18n/locale-context'
import { PageHeader } from '@/components/layout/page-header'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { BackToEvening } from '@/components/tournament/evening-card'
import { ConfirmSheet } from '@/components/ui/confirm-sheet'
import { generateWhatsAppSettlementText } from '@/lib/calculations/summary'
import { finalizeGameAction, reopenGameAction } from '@/app/actions/games'
import { shareText } from '@/lib/native/share'
import { isNativePlatform } from '@/lib/native/platform'
import { notifySuccess } from '@/lib/native/feedback'
import type { Game, Player, GameResult, Settlement } from '@/lib/domain/types'

interface ResultsClientProps {
  groupId: string
  gameId: string
  game: Game
  players: Player[]
  results: GameResult[]
  settlements: Settlement[]
  /** Who pays whom is in the evening's summary, with the other games. */
  inEvening?: boolean
  /** Another game of the evening is still going: nothing to settle or send yet. */
  waiting?: boolean
}

export default function ResultsClient({
  groupId,
  gameId,
  game,
  players,
  results,
  settlements,
  inEvening = false,
  waiting = false,
}: ResultsClientProps) {
  const { t, locale } = useLocale()
  const router = useRouter()
  const [finalizing, setFinalizing] = useState(false)
  const [reopening, setReopening] = useState(false)
  const [reopenError, setReopenError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [showReopenConfirm, setShowReopenConfirm] = useState(false)

  const playerNames = useMemo(
    () => new Map(players.map((p) => [p.id, p.display_name])),
    [players],
  )

  const getName = (id: string) => playerNames.get(id) ?? id

  const sorted = useMemo(
    () => [...results].sort((a, b) => b.final_balance - a.final_balance),
    [results],
  )

  const currencyKey = (game.currency ?? 'ILS') as 'ILS' | 'USD' | 'EUR'
  const symbol = t.currency[currencyKey]
  const isFinalized = !!game.finalized_at

  const settlementTransfers = useMemo(
    () =>
      settlements.map((s) => ({
        from: s.from_player_id,
        to: s.to_player_id,
        amount: s.amount,
      })),
    [settlements],
  )

  // Save the table to the group's history. On failure the buttons come
  // back and the screen says so, rather than failing silently.
  const finalize = useCallback(async (): Promise<boolean> => {
    setFinalizing(true)
    setSaveError('')
    try {
      if ((await finalizeGameAction(gameId, groupId)) === 'saved') return true
      // Another game opened meanwhile: the page comes back without the transfers.
      setFinalizing(false)
      router.refresh()
      return false
    } catch (err) {
      console.error('Failed to finalize game:', err)
      setSaveError(t.results.saveFailed)
      setFinalizing(false)
      return false
    }
  }, [gameId, groupId, router, t])

  const finalizeAndNavigate = useCallback(async () => {
    if (finalizing) return
    if (await finalize()) router.push(`/groups/${groupId}`)
  }, [finalizing, finalize, groupId, router])

  // Send the game back to the cash-out form with the entered amounts intact,
  // for when the settlements come out wrong and need a correction.
  const handleBackToEditing = useCallback(async () => {
    if (reopening || finalizing) return
    setReopenError('')
    setReopening(true)
    try {
      await reopenGameAction(gameId)
      router.replace(`/groups/${groupId}/games/${gameId}/close`)
    } catch (err) {
      console.error('Failed to reopen game:', err)
      const code = err instanceof Error ? err.message : ''
      setReopenError(
        code === 'reopen_needs_migration'
          ? t.results.reopenNeedsMigration
          : code === 'game_finalized'
            ? t.results.reopenFinalized
            : t.results.reopenFailed,
      )
      setReopening(false)
    }
  }, [gameId, groupId, reopening, finalizing, router, t])

  // A finalized game is already in the group's stats and podium, so reopening
  // it rewrites history — ask first. An unfinalized one goes straight back.
  const requestBackToEditing = useCallback(() => {
    if (reopening || finalizing) return
    setReopenError('')
    if (isFinalized) {
      setShowReopenConfirm(true)
      return
    }
    void handleBackToEditing()
  }, [isFinalized, reopening, finalizing, handleBackToEditing])

  const handleCloseWithoutSharing = useCallback(async () => {
    if (finalizing || reopening) return
    await finalizeAndNavigate()
  }, [finalizing, reopening, finalizeAndNavigate])

  const handleWhatsAppShareAndClose = useCallback(async () => {
    if (finalizing) return

    if (isFinalized) {
      router.push(`/groups/${groupId}`)
      return
    }

    const text = generateWhatsAppSettlementText(game, settlementTransfers, playerNames, locale)
    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`

    if (!isNativePlatform()) {
      // On the web, open WhatsApp first, still inside the tap: a browser
      // blocks a window opened after an await. This tab saves meanwhile.
      window.open(waUrl, '_blank', 'noopener,noreferrer')
      await finalizeAndNavigate()
      return
    }

    // In the app, save BEFORE the share sheet. Picking WhatsApp sends the
    // app to the background, and Android may suspend or reload it before
    // the share comes back; saving afterwards used to leave the table
    // closed but never saved, with nothing on screen to say so.
    if (!(await finalize())) return

    // The system sheet puts the settlement wherever the group actually
    // talks. Only with no sheet at all fall back to wa.me; a dismissed
    // sheet is the person's choice, not a reason to open WhatsApp anyway.
    const outcome = await shareText(text, t.results.settlements)
    if (outcome === 'unavailable') window.open(waUrl, '_blank', 'noopener,noreferrer')

    await notifySuccess()
    router.push(`/groups/${groupId}`)
  }, [
    t,
    locale,
    game,
    settlementTransfers,
    playerNames,
    finalizing,
    isFinalized,
    groupId,
    router,
    finalize,
    finalizeAndNavigate,
  ])

  if (results.length === 0) {
    return (
      <>
        <PageHeader title={t.results.title} showBack />
        <div className="flex-1 flex items-center justify-center">
          <p className="text-text-muted">{t.common.noData}</p>
        </div>
      </>
    )
  }

  const buttonLabel = finalizing
    ? t.results.savingGame
    : isFinalized
      ? t.results.backToGroup
      : t.results.shareAndClose

  return (
    <>
      <PageHeader title={t.results.title} showBack />

      <main className="flex-1 px-4 py-4 flex flex-col gap-5">
        <section>
          <h2 className="text-base font-semibold text-text-primary mb-3">
            {t.results.title}
          </h2>
          <div className="flex flex-col gap-2">
            {sorted.map((r) => (
              <Card key={r.player_id}>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-text-primary">
                    {getName(r.player_id)}
                  </span>
                  <span
                    className={`text-lg font-bold font-mono ${
                      r.final_balance >= 0 ? 'text-positive' : 'text-negative'
                    }`}
                    dir="ltr"
                  >
                    {symbol}
                    {Math.abs(r.final_balance)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-xs text-text-muted">
                  <span>
                    {t.results.buyIn}:{' '}
                    <span dir="ltr">
                      {symbol}
                      {r.total_buy_in}
                    </span>
                  </span>
                  <span>
                    {t.results.cashOut}:{' '}
                    <span dir="ltr">
                      {symbol}
                      {r.cash_out}
                    </span>
                  </span>
                  {r.expense_credit > 0 && (
                    <span>
                      {t.results.food}:{' '}
                      <span dir="ltr">
                        +{symbol}
                        {r.expense_credit}
                      </span>
                    </span>
                  )}
                  {r.expense_debt > 0 && r.expense_credit === 0 && (
                    <span>
                      {t.results.food}:{' '}
                      <span dir="ltr">
                        -{symbol}
                        {r.expense_debt}
                      </span>
                    </span>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </section>

        {!inEvening && !waiting && settlements.length > 0 && (
          <section>
            <h2 className="text-base font-semibold text-text-primary mb-3">
              {t.results.settlements}
            </h2>
            <div className="flex flex-col gap-2">
              {settlements.map((s) => (
                <Card key={s.id} elevated>
                  <div className="flex items-center justify-between">
                    <span className="text-text-primary">
                      {getName(s.from_player_id)}{' '}
                      <span className="text-text-muted">{t.results.paysTo}</span>{' '}
                      {getName(s.to_player_id)}
                    </span>
                    <span className="font-bold text-accent font-mono" dir="ltr">
                      {symbol}{s.amount}
                    </span>
                  </div>
                </Card>
              ))}
            </div>
          </section>
        )}

        {saveError && (
          <p className="text-sm text-negative text-center" role="alert">{saveError}</p>
        )}
        {reopenError && (
          <p className="text-sm text-negative text-center">{reopenError}</p>
        )}

        <div className="flex flex-col gap-3 mt-auto pt-4">
          {waiting ? (
            <BackToEvening groupId={groupId} disabled={reopening} />
          ) : inEvening ? (
            <Button
              fullWidth
              size="lg"
              onClick={() => router.push(`/groups/${groupId}/games/${gameId}/evening`)}
              disabled={reopening}
            >
              {t.tour.evening}
            </Button>
          ) : (
            <Button
              fullWidth
              size="lg"
              onClick={handleWhatsAppShareAndClose}
              disabled={finalizing || reopening}
            >
              {buttonLabel}
            </Button>
          )}
          {/* Saving the table to history and telling the group about it are
              two different things. Sharing used to be the only route to the
              first, so anyone who did not want a WhatsApp message had no way
              to finish a table at all. */}
          {!isFinalized && !inEvening && !waiting && (
            <Button
              variant="secondary"
              fullWidth
              size="lg"
              onClick={handleCloseWithoutSharing}
              disabled={finalizing || reopening}
            >
              {finalizing ? t.results.savingGame : t.results.closeWithoutSharing}
            </Button>
          )}
          {/* Available after finalizing too: a miscount found the next morning
              still needs a way back. Reopening a finalized game pulls it out of
              the group stats and podium until it is closed and saved again. */}
          <Button
            variant="secondary"
            fullWidth
            size="lg"
            onClick={requestBackToEditing}
            disabled={finalizing || reopening}
          >
            {reopening ? t.results.reopening : t.results.editData}
          </Button>
          {/* Leaving a game that is not saved yet must not require either
              finalizing it or trusting router.back(). Without this, the only
              ways off this screen committed the game to history or guessed a
              destination — and a game left closed-but-unsaved used to vanish
              from the group screen entirely. */}
          {!isFinalized && !inEvening && !waiting && (
            <button
              type="button"
              disabled={finalizing || reopening}
              onClick={() => router.push(`/groups/${groupId}`)}
              className="text-sm text-text-muted min-h-[44px] active:opacity-60
                transition-opacity disabled:opacity-40"
            >
              {t.results.leaveWithoutSaving}
            </button>
          )}
        </div>
      </main>

      <ConfirmSheet
        open={showReopenConfirm}
        onClose={() => setShowReopenConfirm(false)}
        title={t.results.reopenFinalizedTitle}
        message={t.results.reopenFinalizedWarning}
        confirmLabel={t.results.reopenFinalizedConfirm}
        cancelLabel={t.common.cancel}
        onConfirm={handleBackToEditing}
      />
    </>
  )
}
