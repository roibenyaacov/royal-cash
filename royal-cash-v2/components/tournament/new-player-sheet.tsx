'use client'

import { useState } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { createPlayerAction } from '@/app/actions/players'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toTourPlayer, type TourPlayer } from './tour-player'

/** Adds a player to the group, by name, and hands them back. */
export function NewPlayerForm({
  groupId,
  onAdded,
}: {
  groupId: string
  onAdded: (player: TourPlayer) => void | Promise<void>
}) {
  const { t } = useLocale()
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim() || saving) return
    setSaving(true)
    setError('')
    try {
      await onAdded(toTourPlayer(await createPlayerAction(groupId, name.trim())))
      setName('')
    } catch (err) {
      console.error('Failed to add player:', err)
      setError(t.tour.errors.other)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      <Input label={t.players.playerName} value={name} onChange={(e) => setName(e.target.value)} error={error} autoFocus />
      <Button type="submit" fullWidth disabled={!name.trim() || saving}>
        {saving ? t.common.loading : t.tour.addPlayer}
      </Button>
    </form>
  )
}

export function NewPlayerSheet({
  open,
  onClose,
  groupId,
  onAdded,
}: {
  open: boolean
  onClose: () => void
  groupId: string
  onAdded: (player: TourPlayer) => void
}) {
  const { t } = useLocale()
  return (
    <BottomSheet open={open} onClose={onClose} title={t.tour.newPlayer}>
      <NewPlayerForm groupId={groupId} onAdded={onAdded} />
    </BottomSheet>
  )
}
