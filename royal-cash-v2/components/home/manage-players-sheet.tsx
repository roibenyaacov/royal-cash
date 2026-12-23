'use client'

import { useState } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { createPlayerAction } from '@/app/actions/players'
import { PlayerSheet } from '@/components/groups/player-sheet'
import { PlayerAvatar } from '@/components/games/player-avatar'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { IosListGroup, IosListRow } from '@/components/ui/ios-list'
import type { Player, PlayerGroupStats } from '@/lib/domain/types'

/** Which part is up: the whole roster, or one player (and where closing leads). */
export type PlayersView = { player: string; from: 'home' | 'list' } | 'list' | null

// The group's players without leaving the home: add one, or open one to link,
// invite or remove. The actions render the home again, so the roster below
// and the "two players" rule follow at once.
export function ManagePlayersSheet({
  view,
  setView,
  groupId,
  roster,
  stats,
  currentUserId,
  canRemove,
}: {
  view: PlayersView
  setView: (view: PlayersView) => void
  groupId: string
  roster: Player[]
  stats: PlayerGroupStats[]
  currentUserId: string | null
  canRemove: boolean
}) {
  const { t } = useLocale()
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const one = view && view !== 'list' ? view : null
  const player = one ? (roster.find((p) => p.id === one.player) ?? null) : null

  const add = async () => {
    if (!name.trim() || saving) return
    setSaving(true)
    setError('')
    try {
      await createPlayerAction(groupId, name.trim())
      setName('')
    } catch (err) {
      console.error('Failed to add player:', err)
      setError(t.common.error)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <BottomSheet open={view === 'list'} onClose={() => setView(null)} title={t.home.managePlayers}>
        <div className="flex flex-col gap-4">
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void add()
            }}
          >
            <div className="flex-1 min-w-0">
              <Input label={t.players.playerName} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <Button type="submit" className="shrink-0" disabled={!name.trim() || saving}>
              {saving ? t.common.loading : t.home.add}
            </Button>
          </form>
          {error && (
            <p role="alert" className="text-sm text-negative">
              {error}
            </p>
          )}
          {roster.length > 0 && (
            <IosListGroup>
              {roster.map((p) => (
                <IosListRow
                  key={p.id}
                  onClick={() => setView({ player: p.id, from: 'list' })}
                  leading={
                    <PlayerAvatar
                      playerId={p.linked_user_id ?? p.id}
                      imageUrl={p.avatar_url ?? null}
                      name={p.display_name}
                      size={40}
                    />
                  }
                >
                  <span className="font-medium text-text-primary truncate">{p.display_name}</span>
                </IosListRow>
              ))}
            </IosListGroup>
          )}
        </div>
      </BottomSheet>

      <PlayerSheet
        key={player?.id}
        player={player}
        stats={player ? stats.find((s) => s.player_id === player.id) : undefined}
        currency="ILS"
        groupId={groupId}
        currentUserId={currentUserId}
        canViewPrivate={!!player && !!currentUserId && player.linked_user_id === currentUserId}
        canRemove={canRemove}
        onClose={() => setView(one?.from === 'list' ? 'list' : null)}
      />
    </>
  )
}
