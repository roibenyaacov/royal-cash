'use client'

import { useState } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { InviteLink } from '@/components/ui/invite-link'
import { IosListGroup, IosListRow } from '@/components/ui/ios-list'
import { Loading } from '@/components/ui/loading'
import { PlayerAvatar } from '@/components/games/player-avatar'
import { generateGameAccessLink } from '@/app/actions/invites'
import { getGameAccessUrl } from '@/lib/site-url'
import type { Player, Currency } from '@/lib/domain/types'

type Tab = 'existing' | 'new'

type Props = {
  open: boolean
  onClose: () => void
  gameId: string
  gameName: string
  defaultBuyIn: number
  currency: Currency
  playersNotInGame: Player[]
  playersAtZeroBuyIn: Player[]
  existingNames: string[]
  addingPlayerId: string | null
  savingNew: boolean
  /** Seat every selected player, each with one default buy-in. */
  onAddExisting: (playerIds: string[]) => Promise<void>
  onAddBuyInToPlayer: (playerId: string) => Promise<void>
  onAddNew: (
    name: string,
    addToGroup: boolean,
    withBuyIn: boolean,
  ) => Promise<void>
}

export function AddPlayerToGameSheet({
  open,
  onClose,
  gameId,
  gameName,
  defaultBuyIn,
  currency,
  playersNotInGame,
  playersAtZeroBuyIn,
  existingNames,
  addingPlayerId,
  savingNew,
  onAddExisting,
  onAddBuyInToPlayer,
  onAddNew,
}: Props) {
  const { t } = useLocale()
  const [tab, setTab] = useState<Tab>('existing')
  const [newName, setNewName] = useState('')
  const [addToGroup, setAddToGroup] = useState(false)
  const [inviteUrl, setInviteUrl] = useState<string | null>(null)
  const [generatingInvite, setGeneratingInvite] = useState(false)
  // Tap the players who ARE here, then add them all at once.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // Only ids that can still be added (realtime may have seated someone).
  const selectedToAdd = playersNotInGame
    .filter((p) => selectedIds.has(p.id))
    .map((p) => p.id)
  const allSelected =
    playersNotInGame.length > 0 &&
    selectedToAdd.length === playersNotInGame.length

  async function handleAddSelected() {
    if (selectedToAdd.length === 0) return
    const ids = selectedToAdd
    setSelectedIds(new Set())
    await onAddExisting(ids)
  }

  const symbol = t.currency[currency]

  // Block names that collide with a player already in the game — two players
  // sharing a name on the table is impossible to tell apart afterwards.
  const normalizeName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()
  const trimmedNewName = newName.trim()
  const isDuplicateName =
    trimmedNewName.length > 0 &&
    existingNames.some((n) => normalizeName(n) === normalizeName(trimmedNewName))

  function handleClose() {
    setTab('existing')
    setNewName('')
    setAddToGroup(false)
    setSelectedIds(new Set())
    onClose()
  }

  async function handleGenerateInvite() {
    setGeneratingInvite(true)
    try {
      const { token } = await generateGameAccessLink(gameId, { expiresInHours: 24 })
      setInviteUrl(getGameAccessUrl(token))
    } catch (err) {
      console.error('Failed to generate game link:', err)
    } finally {
      setGeneratingInvite(false)
    }
  }

  async function handleSubmitNew(withBuyIn: boolean) {
    if (!trimmedNewName || savingNew || isDuplicateName) return
    await onAddNew(trimmedNewName, addToGroup, withBuyIn)
    setNewName('')
    setAddToGroup(false)
    setTab('existing')
  }

  return (
    <BottomSheet open={open} onClose={handleClose} title={t.players.addToGameTitle}>
      <div className="flex flex-col gap-4">
        <div className="flex rounded-lg border border-border overflow-hidden">
          <button
            type="button"
            onClick={() => setTab('existing')}
            className={`flex-1 py-2.5 text-sm font-medium transition-colors ${
              tab === 'existing'
                ? 'bg-accent/15 text-accent'
                : 'bg-surface text-text-muted'
            }`}
          >
            {t.players.addExistingTab}
          </button>
          <button
            type="button"
            onClick={() => setTab('new')}
            className={`flex-1 py-2.5 text-sm font-medium transition-colors ${
              tab === 'new'
                ? 'bg-accent/15 text-accent'
                : 'bg-surface text-text-muted'
            }`}
          >
            {t.players.addNewTab}
          </button>
        </div>

        {tab === 'existing' && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-text-secondary">
                {t.players.selectWhoIsHere}{' '}
                <span className="text-text-muted">
                  ({t.players.initialBuyIn.replace('{amount}', `${symbol}${defaultBuyIn}`)})
                </span>
              </p>
              {playersNotInGame.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(
                      allSelected
                        ? new Set()
                        : new Set(playersNotInGame.map((p) => p.id)),
                    )
                  }
                  className="text-xs font-medium text-accent shrink-0 min-h-[32px] px-1"
                >
                  {allSelected ? t.players.clearSelection : t.players.selectAll}
                </button>
              )}
            </div>
            {playersNotInGame.length === 0 ? (
              <p className="text-sm text-text-muted text-center py-4">
                {t.players.noPlayersToAdd}
              </p>
            ) : (
              <>
                <IosListGroup>
                  {playersNotInGame.map((player) => {
                    const selected = selectedIds.has(player.id)
                    return (
                      <IosListRow
                        key={player.id}
                        onClick={() => toggleSelected(player.id)}
                        showChevron={false}
                        leading={
                          <PlayerAvatar
                            playerId={player.linked_user_id ?? player.id}
                            imageUrl={player.avatar_url ?? null}
                            name={player.display_name}
                            size={36}
                          />
                        }
                        trailing={<CheckCircle checked={selected} />}
                      >
                        <span
                          className={`font-medium ${
                            selected ? 'text-accent' : 'text-text-primary'
                          }`}
                        >
                          {player.display_name}
                        </span>
                      </IosListRow>
                    )
                  })}
                </IosListGroup>
                <Button
                  fullWidth
                  onClick={handleAddSelected}
                  disabled={selectedToAdd.length === 0}
                >
                  {selectedToAdd.length === 0
                    ? t.players.selectPlayersFirst
                    : t.players.addSelected.replace(
                        '{count}',
                        String(selectedToAdd.length),
                      )}
                </Button>
              </>
            )}

            {playersAtZeroBuyIn.length > 0 && (
              <div className="flex flex-col gap-2 pt-2">
                <p className="text-xs text-text-muted">{t.players.playersAtZeroBuyIn}</p>
                <IosListGroup>
                  {playersAtZeroBuyIn.map((player) => (
                    <IosListRow
                      key={player.id}
                      onClick={() => onAddBuyInToPlayer(player.id)}
                      showChevron={false}
                      trailing={
                        addingPlayerId === player.id ? (
                          <span className="text-xs text-text-muted shrink-0">
                            {t.players.addingPlayer}
                          </span>
                        ) : (
                          <span className="text-accent text-[15px] font-medium shrink-0">
                            {t.players.addFirstBuyIn}
                          </span>
                        )
                      }
                    >
                      <span className="font-medium text-text-primary">
                        {player.display_name}
                      </span>
                    </IosListRow>
                  ))}
                </IosListGroup>
              </div>
            )}
          </div>
        )}

        {tab === 'new' && (
          <div className="flex flex-col gap-4">
            <div>
              <Input
                label={t.players.playerName}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                autoFocus
              />
              {isDuplicateName && (
                <p className="mt-1.5 text-xs text-negative">
                  {t.players.duplicateName}
                </p>
              )}
            </div>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={addToGroup}
                onChange={(e) => setAddToGroup(e.target.checked)}
                className="mt-1 w-4 h-4 rounded border-border accent-accent"
              />
              <div>
                <p className="text-sm font-medium text-text-primary">
                  {t.players.addToGroupToggle}
                </p>
                <p className="text-xs text-text-muted mt-0.5">
                  {t.players.addToGroupHint}
                </p>
              </div>
            </label>

            <div className="flex flex-col gap-2">
              <Button
                fullWidth
                onClick={() => handleSubmitNew(true)}
                disabled={!trimmedNewName || savingNew || isDuplicateName}
              >
                {savingNew
                  ? t.common.loading
                  : `${t.players.addPlayer} (${symbol}${defaultBuyIn})`}
              </Button>
              <Button
                fullWidth
                variant="secondary"
                onClick={() => handleSubmitNew(false)}
                disabled={!trimmedNewName || savingNew || isDuplicateName}
              >
                {savingNew ? t.common.loading : t.players.addWithoutBuyIn}
              </Button>
            </div>
          </div>
        )}

        <div className="border-t border-border pt-4 flex flex-col gap-3">
          <div>
            <p className="text-sm font-medium text-text-primary">
              {t.players.inviteToTable}
            </p>
            <p className="text-xs text-text-muted mt-0.5">
              {t.players.inviteToTableDesc}
            </p>
          </div>
          {generatingInvite ? (
            <div className="flex justify-center py-2">
              <Loading />
            </div>
          ) : inviteUrl ? (
            <InviteLink
              url={inviteUrl}
              title={gameName}
              message={`${gameName} — ${t.invites.viewGame}`}
            />
          ) : (
            <Button variant="secondary" fullWidth onClick={handleGenerateInvite}>
              {t.invites.generateGameLink}
            </Button>
          )}
        </div>
      </div>
    </BottomSheet>
  )
}

function CheckCircle({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
        checked ? 'border-accent bg-accent text-black' : 'border-border'
      }`}
    >
      {checked && (
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3.5 8.5l3 3 6-7" />
        </svg>
      )}
    </span>
  )
}
