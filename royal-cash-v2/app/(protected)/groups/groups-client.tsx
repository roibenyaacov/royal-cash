'use client'

import { useEffect, useMemo, useOptimistic, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLocale } from '@/lib/i18n/locale-context'
import { Button } from '@/components/ui/button'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Input } from '@/components/ui/input'
import { MoneyInput } from '@/components/ui/money-input'
import { Toggle } from '@/components/ui/toggle'
import { Loading } from '@/components/ui/loading'
import { InviteLink } from '@/components/ui/invite-link'
import { GearIcon, HeaderIconButton } from '@/components/ui/header-icon-button'
import { GroupSettingsSheet } from '@/components/groups/group-settings-sheet'
import { PasteInvite } from '@/components/groups/paste-invite'
import { createGroupAction } from '@/app/actions/groups'
import { generateGroupInviteLink } from '@/app/actions/invites'
import { getGroupInviteUrl } from '@/lib/site-url'
import { GroupChips, rememberHomeGroup, type HomeGroupChip } from '@/components/home/group-chips'
import { HomeActions, ParallelStart } from '@/components/home/home-actions'
import { ManagePlayersSheet, type PlayersView } from '@/components/home/manage-players-sheet'
import { LiveHero } from '@/components/home/live-hero'
import { EveningCard } from '@/components/tournament/evening-card'
import { TournamentHero } from '@/components/home/tournament-hero'
import {
  GroupBoard,
  PlayersStrip,
  RecentNights,
  type HomePlayer,
} from '@/components/home/group-stats'
import { Chevron, GOLD, Reveal } from '@/components/home/home-bits'
import { useFreshOnReturn } from '@/hooks/use-fresh-on-return'
import { useLiveGamesWatch } from '@/hooks/use-live-games-watch'
import type { NightGame } from '@/lib/calculations/night'
import { greetingKey } from '@/lib/display/home'
import type { BoardRow, NightSummary } from '@/lib/display/home-board'
import type { LiveGameSnapshot } from '@/lib/db/home'
import type { TournamentState } from '@/lib/tournament/types'
import type { Currency, Group, Player, PlayerGroupStats } from '@/lib/domain/types'

export type HomeData = {
  group: { id: string; name: string }
  chips: HomeGroupChip[]
  lastNightDate: string | null
  players: HomePlayer[]
  /** The same players in full, for managing them here. */
  roster: Player[]
  stats: PlayerGroupStats[]
  currentUserId: string | null
  canRemovePlayers: boolean
  /** One-night players who appear in results but not in the roster. */
  extraPlayers: HomePlayer[]
  /** Every table open in this group now, oldest first. */
  live: (
    | {
        gameId: string
        kind: 'cash'
        currency: Currency
        createdAt: string
        snapshot: LiveGameSnapshot | null
        seatedIds: string[]
      }
    | { gameId: string; kind: 'tournament'; tournament: TournamentState }
  )[]
  /** Tonight's games, once one of several is done and the evening is not closed. */
  evening: NightGame[] | null
  /** Every open table I can see, in any group. */
  liveIds: string[]
  liveElsewhere: { gameId: string; groupId: string; groupName: string }[]
  /** Null when the group keeps its table off the home (a group setting). */
  board: BoardRow[] | null
  boardNights: number
  recent: NightSummary[]
}

const NO_GAMES: string[] = []

export default function GroupsClient({
  initialGroups,
  firstName = '',
  home: latest,
  renderId,
}: {
  initialGroups: Group[]
  firstName?: string
  home: HomeData | null
  renderId: string
}) {
  const { t } = useLocale()
  const router = useRouter()
  const [now, setNow] = useState<Date | null>(null)
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setNow(new Date()), [])

  // Every group shown so far is kept, so going back to one is immediate and the
  // server's answer only updates it. A group not seen yet waits dimmed.
  const [kept, setKept] = useState<{ latest: HomeData | null; byGroup: Record<string, HomeData> }>({
    latest: null,
    byGroup: {},
  })
  if (latest && latest !== kept.latest) {
    setKept({ latest, byGroup: { ...kept.byGroup, [latest.group.id]: latest } })
  }
  const latestId = latest?.group.id ?? ''
  const [pickedId, setPickedId] = useOptimistic(latestId)
  const [switching, startSwitch] = useTransition()
  const home = pickedId === latestId ? latest : (kept.byGroup[pickedId] ?? latest)
  const waiting = home !== null && home.group.id !== pickedId

  function pickGroup(id: string) {
    // The cookie is what the server reads to know which group to render.
    rememberHomeGroup(id)
    startSwitch(() => {
      setPickedId(id)
      router.refresh()
    })
  }

  useFreshOnReturn(renderId)
  useLiveGamesWatch(latest?.liveIds ?? NO_GAMES, latest?.evening ?? null)

  const [playersView, setPlayersView] = useState<PlayersView>(null)
  const [showSettings, setShowSettings] = useState(false)

  // ----- create group -----
  const [showCreate, setShowCreate] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [saving, setSaving] = useState(false)
  const [newBuyIn, setNewBuyIn] = useState('50')
  const [membersCanRemove, setMembersCanRemove] = useState(true)
  const [showGroupTable, setShowGroupTable] = useState(true)
  const parsedBuyIn = parseInt(newBuyIn, 10)
  const buyInValid = Number.isInteger(parsedBuyIn) && parsedBuyIn > 0

  const handleCreate = async () => {
    if (!newGroupName.trim() || !buyInValid || saving) return
    setSaving(true)
    try {
      const group = await createGroupAction(newGroupName.trim(), {
        defaultBuyIn: parsedBuyIn,
        membersCanRemovePlayers: membersCanRemove,
        showGroupTable,
      })
      // The new group becomes home.
      rememberHomeGroup(group.id)
      setNewGroupName('')
      setShowCreate(false)
      router.refresh()
    } catch (err) {
      console.error('Failed to create group:', err)
    } finally {
      setSaving(false)
    }
  }

  // ----- invite -----
  const groupId = home?.group.id ?? null
  const [showInvite, setShowInvite] = useState(false)
  const [invite, setInvite] = useState<{ groupId: string; url: string } | null>(null)
  const [generatingInvite, setGeneratingInvite] = useState(false)
  const inviteUrl = invite && invite.groupId === groupId ? invite.url : null
  async function handleGenerateInvite() {
    if (!groupId) return
    setGeneratingInvite(true)
    try {
      const { token } = await generateGroupInviteLink(groupId, { role: 'member' })
      setInvite({ groupId, url: getGroupInviteUrl(token) })
    } catch (err) {
      console.error('Failed to generate invite:', err)
    } finally {
      setGeneratingInvite(false)
    }
  }

  const byId = useMemo(() => {
    const m = new Map<string, HomePlayer>()
    for (const p of [...(home?.extraPlayers ?? []), ...(home?.players ?? [])]) m.set(p.id, p)
    return m
  }, [home])

  const createSheet = (
    <BottomSheet open={showCreate} onClose={() => setShowCreate(false)} title={t.groups.createGroup}>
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
        <Toggle
          checked={showGroupTable}
          onChange={setShowGroupTable}
          label={t.groups.showGroupTable}
          hint={t.groups.showGroupTableHint}
        />
        <Button fullWidth onClick={handleCreate} disabled={!newGroupName.trim() || !buyInValid || saving}>
          {saving ? t.common.loading : t.groups.createGroup}
        </Button>
        {initialGroups.length > 0 && (
          <div className="pt-2 border-t border-border">
            <PasteInvite />
          </div>
        )}
      </div>
    </BottomSheet>
  )

  // ----- first visit: no group yet -----
  if (!home) {
    const steps = [
      t.home.welcomeStep1,
      t.home.welcomeStep2,
      t.home.welcomeStep3,
    ]
    return (
      <>
        <main className="flex-1 flex flex-col justify-center px-6 pb-10 pt-6 text-center">
          <Reveal index={0}>
            <div
              className="mx-auto mb-6 w-24 h-24 rounded-[28px] border border-accent/45 flex items-center justify-center text-accent"
              style={{ background: 'radial-gradient(circle at 30% 25%, #2a2416, #141414)' }}
            >
              <svg viewBox="0 0 24 24" className="w-11 h-11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden>
                <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" />
              </svg>
            </div>
          </Reveal>
          <Reveal index={1}>
            <h1 className="text-2xl font-bold text-text-primary">
              {firstName ? t.home.welcomeName.replace('{name}', firstName) : t.home.welcome}
            </h1>
            <p className="text-[15px] text-text-secondary mt-2 leading-relaxed">{t.home.welcomeBody}</p>
          </Reveal>
          <div className="flex flex-col gap-2.5 my-7 text-start">
            {steps.map((title, idx) => (
              <Reveal key={idx} index={2 + idx}>
                <div className="flex items-center gap-3 rounded-2xl bg-surface border border-border px-3.5 py-3">
                  <span className="w-7 h-7 rounded-full bg-accent/15 text-accent text-sm font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span className="text-[15px] text-text-primary">{title}</span>
                </div>
              </Reveal>
            ))}
          </div>
          <Reveal index={5} className="flex flex-col gap-3">
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="h-[52px] rounded-xl text-base font-bold text-black active:opacity-85"
              style={{ background: GOLD }}
            >
              {t.groups.createGroup}
            </button>
            <PasteInvite prominent />
          </Reveal>
        </main>
        {createSheet}
      </>
    )
  }

  // ----- the group home -----
  const { group, live } = home
  const fullGroup = initialGroups.find((g) => g.id === group.id)
  const dim = `transition-opacity duration-150 ${waiting ? 'pointer-events-none opacity-40' : ''}`
  const seatedFor = (ids: string[]) =>
    ids.map((id) => byId.get(id)).filter((p): p is HomePlayer => !!p).map((p) => ({
      id: p.id,
      avatarSeed: p.avatarSeed,
      imageUrl: p.imageUrl,
      name: p.name,
    }))
  const canOpen = home.players.length >= 2
  const missingKinds = (['cash', 'tournament'] as const).filter((k) => !live.some((g) => g.kind === k))
  let step = 0

  return (
    <>
      <main className="flex-1 px-4 pt-3 pb-8 flex flex-col gap-6">
        <div className="flex flex-col gap-3.5">
          <Reveal index={step++} className="px-1 flex items-center justify-between gap-3">
            {/* The greeting waits for mount: it reads the viewer's own clock. */}
            <h1 className="text-2xl font-bold text-text-primary truncate min-h-8">
              {now && `${t.groups[greetingKey(now.getHours())]}${firstName ? `, ${firstName}` : ''}`}
            </h1>
            <HeaderIconButton
              label={t.groups.settings}
              disabled={waiting}
              onClick={() => setShowSettings(true)}
              className="shrink-0"
            >
              <GearIcon />
            </HeaderIconButton>
          </Reveal>

          <Reveal index={step++}>
            <GroupChips
              groups={latest?.chips ?? home.chips}
              selectedId={pickedId}
              busy={switching}
              onSelect={pickGroup}
              onAdd={() => setShowCreate(true)}
            />
          </Reveal>
        </div>

        <div className={`flex flex-col gap-3.5 -mt-2.5 ${dim}`}>
          {home.liveElsewhere.map((g) => (
            <Reveal key={g.gameId} index={step++}>
              <Link
                href={`/groups/${g.groupId}/games/${g.gameId}`}
                className="flex items-center gap-2.5 rounded-xl border border-positive/25 bg-positive/[0.07] px-3.5 py-2.5 text-sm text-text-primary active:bg-positive/10"
              >
                <span className="home-ping w-[7px] h-[7px] rounded-full bg-positive shrink-0" />
                <span className="truncate">{t.home.liveIn.replace('{group}', g.groupName)}</span>
                <Chevron className="ms-auto text-positive" />
              </Link>
            </Reveal>
          ))}

          {live.length === 0 && home.evening && (
            <Reveal index={step++}>
              <EveningCard groupId={group.id} games={home.evening} />
            </Reveal>
          )}

          {live.length === 0 ? (
            <Reveal index={step++}>
              {/* Closing the evening comes first; another game is still a tap away. */}
              {home.evening ? (
                <ParallelStart groupId={group.id} kinds={missingKinds} canOpen={canOpen} />
              ) : (
                <HomeActions groupId={group.id} canOpen={canOpen} onNeedPlayers={() => setPlayersView('list')} />
              )}
            </Reveal>
          ) : (
            <Reveal index={step++} className="flex flex-col gap-2.5">
              {live.map((g) =>
                g.kind === 'tournament' ? (
                  <TournamentHero key={g.gameId} initial={g.tournament} compact={live.length > 1} />
                ) : (
                  <LiveHero
                    key={g.gameId}
                    gameId={g.gameId}
                    groupId={group.id}
                    currency={g.currency}
                    createdAt={g.createdAt}
                    initialSnapshot={g.snapshot}
                    seated={seatedFor(g.seatedIds)}
                    compact={live.length > 1}
                  />
                ),
              )}
              {home.evening && <EveningCard groupId={group.id} games={home.evening} />}
              <ParallelStart groupId={group.id} kinds={missingKinds} canOpen={canOpen} />
            </Reveal>
          )}
        </div>

        <div className={`flex flex-col gap-6 ${dim}`}>
          {home.board && (
            <Reveal index={step++}>
              <GroupBoard
                rows={home.board}
                players={byId}
                currency="ILS"
                nights={home.boardNights}
              />
            </Reveal>
          )}

          {home.recent.length > 0 && (
            <Reveal index={step++}>
              <RecentNights nights={home.recent} players={byId} currency="ILS" groupId={group.id} />
            </Reveal>
          )}

          <Reveal index={step++}>
            <PlayersStrip
              players={home.players}
              onManage={() => setPlayersView('list')}
              onPick={(player) => setPlayersView({ player, from: 'home' })}
              onInvite={() => {
                setShowInvite(true)
                if (!inviteUrl) handleGenerateInvite()
              }}
            />
          </Reveal>
        </div>
      </main>

      {createSheet}

      {fullGroup && (
        <GroupSettingsSheet
          open={showSettings}
          onClose={() => setShowSettings(false)}
          group={fullGroup}
          isOwner={!!home.currentUserId && fullGroup.owner_id === home.currentUserId}
          onSaved={() => router.refresh()}
          onDeleted={() => router.refresh()}
        />
      )}

      <ManagePlayersSheet
        view={playersView}
        setView={setPlayersView}
        groupId={group.id}
        roster={home.roster}
        stats={home.stats}
        currentUserId={home.currentUserId}
        canRemove={home.canRemovePlayers}
      />

      <BottomSheet open={showInvite} onClose={() => setShowInvite(false)} title={t.invites.inviteToGroup}>
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-secondary">{t.invites.inviteToGroupDesc}</p>
          {generatingInvite ? (
            <div className="flex justify-center py-4">
              <Loading />
            </div>
          ) : inviteUrl ? (
            <InviteLink
              url={inviteUrl}
              title={t.invites.inviteToGroup}
              message={t.invites.groupInviteMessage.replace('{groupName}', group.name)}
            />
          ) : (
            <Button fullWidth onClick={handleGenerateInvite}>
              {t.invites.generateGroupLink}
            </Button>
          )}
        </div>
      </BottomSheet>
    </>
  )
}
