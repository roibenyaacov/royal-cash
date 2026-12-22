'use client'

import { useState } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { NewPlayerForm } from './new-player-sheet'
import { PlayerGrid } from './player-grid'
import type { TourPlayer } from './tour-player'

/** Someone from the group who is not in yet, or a brand new name. */
export function AddPlayerSheet({
  open,
  onClose,
  groupId,
  free,
  onPick,
  onNew,
}: {
  open: boolean
  onClose: () => void
  groupId: string
  /** The group's players who are not in the tournament. */
  free: TourPlayer[]
  onPick: (id: string) => Promise<unknown>
  onNew: (player: TourPlayer) => Promise<unknown>
}) {
  const { t } = useLocale()
  const [busy, setBusy] = useState(false)
  return (
    <BottomSheet open={open} onClose={onClose} title={t.tour.addPlayer}>
      <div className="flex flex-col gap-5">
        {free.length === 0 ? (
          <p className="text-base text-text-secondary">{t.tour.everyoneIn}</p>
        ) : (
          <PlayerGrid
            ids={free.map((p) => p.id)}
            people={new Map(free.map((p) => [p.id, p]))}
            disabled={busy}
            onPick={async (id) => {
              setBusy(true)
              try {
                await onPick(id)
              } finally {
                setBusy(false)
              }
            }}
          />
        )}
        <NewPlayerForm
          groupId={groupId}
          onAdded={async (p) => {
            await onNew(p)
          }}
        />
      </div>
    </BottomSheet>
  )
}
