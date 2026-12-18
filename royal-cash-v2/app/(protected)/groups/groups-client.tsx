'use client'

import { useEffect, useState } from 'react'
import { t } from '@/lib/i18n/dictionary'
import { LiveGameCard, type LiveGame } from '@/components/groups/live-game-card'
import { QuickActions } from '@/components/groups/quick-actions'
import { greetingKey } from '@/lib/display/home'
import type { GroupSummary, LiveGameSnapshot } from '@/lib/db/home'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Input } from '@/components/ui/input'
import { MoneyInput } from '@/components/ui/money-input'
import { Toggle } from '@/components/ui/toggle'
import { createGroupAction } from '@/app/actions/groups'
import { PasteInvite } from '@/components/groups/paste-invite'
import type { Group } from '@/lib/domain/types'

export default function GroupsClient({
  initialGroups,
  summaries = {},
  liveGames = [],
  liveSnapshot = null,
  firstName = '',
}: {
  initialGroups: Group[]
  summaries?: Record<string, GroupSummary>
  liveGames?: LiveGame[]
  liveSnapshot?: LiveGameSnapshot | null
  firstName?: string
}) {
  const [groups, setGroups] = useState<Group[]>(initialGroups)
  const [now, setNow] = useState<Date | null>(null)
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setNow(new Date()), [])
  const [showCreate, setShowCreate] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [saving, setSaving] = useState(false)
  const [newBuyIn, setNewBuyIn] = useState('50')
  const [membersCanRemove, setMembersCanRemove] = useState(true)
  const parsedBuyIn = parseInt(newBuyIn, 10)
  const buyInValid = Number.isInteger(parsedBuyIn) && parsedBuyIn > 0

  const handleCreate = async () => {
    if (!newGroupName.trim() || !buyInValid || saving) return
    setSaving(true)
    try {
      const group = await createGroupAction(newGroupName.trim(), {
        defaultBuyIn: parsedBuyIn,
        membersCanRemovePlayers: membersCanRemove,
      })
      setGroups((prev) => [group, ...prev])
      setNewGroupName('')
      setShowCreate(false)
    } catch (err) {
      console.error('Failed to create group:', err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader title={t.groups.myGroups} />

      <main className="flex-1 px-4 py-4 flex flex-col gap-3">
        {groups.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-4 py-20">
            <p className="text-text-muted text-sm text-center">{t.groups.noGroups}</p>
            <Button onClick={() => setShowCreate(true)}>
              {t.groups.createGroup}
            </Button>
            <PasteInvite prominent />
          </div>
        ) : (
          <>
            <p className="text-[20px] font-semibold text-text-primary min-h-[30px] px-1">
              {now && (
                <>
                  {t.groups[greetingKey(now.getHours())]}
                  {firstName ? `, ${firstName}` : ''}
                </>
              )}
            </p>

            {liveGames.length > 0 && (
              <LiveGameCard games={liveGames} initialSnapshot={liveSnapshot} />
            )}

            <QuickActions
              groups={groups.map((g) => ({
                id: g.id,
                name: g.name,
                playerCount: summaries[g.id]?.playerCount ?? 0,
                lastGameDate: summaries[g.id]?.lastGameDate ?? null,
              }))}
            />

            <div className="flex flex-col gap-2">
              {groups.map((group) => (
                <a key={group.id} href={`/groups/${group.id}`}>
                  <div className="flex items-center gap-3 px-4 py-4 rounded-2xl bg-surface-elevated border border-border active:bg-surface transition-colors">
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-text-primary truncate text-base">
                        {group.name}
                      </p>
                    </div>
                    <svg
                      viewBox="0 0 8 13"
                      fill="none"
                      className="w-[7px] h-[11px] shrink-0 opacity-35 text-text-secondary"
                      aria-hidden
                    >
                      <path
                        d="M7 1L1 6.5L7 12"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                </a>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="w-full py-3.5 rounded-2xl font-semibold text-[15px] text-accent border border-accent/40 bg-surface mt-1 active:bg-surface-elevated transition-colors min-h-[48px]"
            >
              {t.groups.createGroup}
            </button>
            <PasteInvite />
          </>
        )}
      </main>

      <BottomSheet
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title={t.groups.createGroup}
      >
        <div className="flex flex-col gap-4">
          <Input
            label={t.groups.groupName}
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder="Friday Night Poker"
            autoFocus
          />
          <div>
            <MoneyInput
              label={t.groups.defaultBuyIn}
              value={newBuyIn}
              onChange={(e) => setNewBuyIn(e.target.value.replace(/\D/g, ''))}
            />
            <p className="text-xs text-text-muted mt-1.5">{t.groups.defaultBuyInHint}</p>
          </div>
          <Toggle
            checked={membersCanRemove}
            onChange={setMembersCanRemove}
            label={t.groups.membersCanRemove}
            hint={t.groups.membersCanRemoveHint}
          />
          <Button
            fullWidth
            onClick={handleCreate}
            disabled={!newGroupName.trim() || !buyInValid || saving}
          >
            {saving ? t.common.loading : t.groups.createGroup}
          </Button>
        </div>
      </BottomSheet>
    </>
  )
}
