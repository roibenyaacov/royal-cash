'use client'

import { useState } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Button } from '@/components/ui/button'
import { ConfirmSheet } from '@/components/ui/confirm-sheet'
import { Input } from '@/components/ui/input'
import { MoneyInput } from '@/components/ui/money-input'
import { Toggle } from '@/components/ui/toggle'
import { archiveGroupAction, updateGroupSettingsAction } from '@/app/actions/groups'
import { FALLBACK_GROUP_BUY_IN, type Group } from '@/lib/domain/types'

type Props = {
  open: boolean
  onClose: () => void
  group: Group
  isOwner: boolean
  onSaved: (group: Group) => void
  onDeleted: () => void
}

export function GroupSettingsSheet({ open, onClose, onDeleted, ...rest }: Props) {
  const { t } = useLocale()
  const [confirmDelete, setConfirmDelete] = useState(false)
  return (
    <>
      <BottomSheet open={open} onClose={onClose} title={t.groups.settings}>
        {/* Remounts on each open, so the form re-seeds from the current group. */}
        {open && (
          <SettingsContent
            onClose={onClose}
            onDelete={() => {
              onClose()
              setConfirmDelete(true)
            }}
            {...rest}
          />
        )}
      </BottomSheet>
      <ConfirmSheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t.groups.archiveGroup}
        message={t.groups.archiveGroupWarning}
        confirmLabel={t.groups.archiveGroupConfirm}
        onConfirm={async () => {
          await archiveGroupAction(rest.group.id)
          onDeleted()
        }}
        requireTyping={rest.group.name}
      />
    </>
  )
}

function SettingsContent({
  onClose,
  group,
  isOwner,
  onSaved,
  onDelete,
}: Omit<Props, 'open' | 'onDeleted'> & { onDelete: () => void }) {
  const { t } = useLocale()
  const currentBuyIn = group.default_buy_in ?? FALLBACK_GROUP_BUY_IN
  const currentCanRemove = group.members_can_remove_players ?? true
  const currentShowTable = group.show_group_table ?? false

  const [name, setName] = useState(group.name)
  const [buyIn, setBuyIn] = useState(String(currentBuyIn))
  const [canRemove, setCanRemove] = useState(currentCanRemove)
  const [showTable, setShowTable] = useState(currentShowTable)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const parsedBuyIn = parseInt(buyIn, 10)
  const buyInValid = Number.isInteger(parsedBuyIn) && parsedBuyIn > 0
  const trimmedName = name.trim()
  const canSave = buyInValid && (!isOwner || trimmedName.length > 0)

  async function handleSave() {
    if (!canSave || saving) return

    const patch: {
      name?: string
      defaultBuyIn?: number
      membersCanRemovePlayers?: boolean
      showGroupTable?: boolean
    } = {}
    if (parsedBuyIn !== currentBuyIn) patch.defaultBuyIn = parsedBuyIn
    if (isOwner && trimmedName !== group.name) patch.name = trimmedName
    if (isOwner && canRemove !== currentCanRemove) {
      patch.membersCanRemovePlayers = canRemove
    }
    if (isOwner && showTable !== currentShowTable) {
      patch.showGroupTable = showTable
    }
    if (Object.keys(patch).length === 0) {
      onClose()
      return
    }

    setSaving(true)
    setError('')
    try {
      const result = await updateGroupSettingsAction(group.id, patch)
      if (!result.success) {
        setError(t.common.error)
        return
      }
      onSaved({
        ...group,
        name: patch.name ?? group.name,
        default_buy_in: patch.defaultBuyIn ?? currentBuyIn,
        members_can_remove_players:
          patch.membersCanRemovePlayers ?? currentCanRemove,
        show_group_table: patch.showGroupTable ?? currentShowTable,
      })
      onClose()
    } catch {
      setError(t.common.error)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {isOwner && (
        <Input
          label={t.groups.groupName}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
        />
      )}

      <div>
        <MoneyInput
          label={t.groups.defaultBuyIn}
          value={buyIn}
          onChange={(e) => setBuyIn(e.target.value.replace(/\D/g, ''))}
        />
        <p className="text-sm text-text-muted mt-1.5">{t.groups.defaultBuyInHint}</p>
      </div>

      <Toggle
        checked={canRemove}
        onChange={setCanRemove}
        disabled={!isOwner}
        label={t.groups.membersCanRemove}
        hint={t.groups.membersCanRemoveHint}
      />

      <Toggle
        checked={showTable}
        onChange={setShowTable}
        disabled={!isOwner}
        label={t.groups.showGroupTable}
        hint={t.groups.showGroupTableHint}
      />

      {!isOwner && (
        <p className="text-sm text-text-muted">{t.groups.ownerOnlyHint}</p>
      )}

      {error && <p className="text-sm text-negative text-center">{error}</p>}

      <div className="flex gap-3 pt-1">
        <Button variant="secondary" fullWidth onClick={onClose}>
          {t.common.cancel}
        </Button>
        <Button fullWidth onClick={handleSave} disabled={!canSave || saving}>
          {saving ? t.common.loading : t.common.save}
        </Button>
      </div>

      {isOwner && (
        <button
          type="button"
          onClick={onDelete}
          className="w-full py-3 rounded-[10px] border border-negative/30 bg-negative/5 text-[14px] font-medium text-negative active:bg-negative/10 transition-colors min-h-[44px]"
        >
          {t.groups.archiveGroup}
        </button>
      )}
    </div>
  )
}
