'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale } from '@/lib/i18n/locale-context'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { ConfirmSheet } from '@/components/ui/confirm-sheet'
import { Input } from '@/components/ui/input'
import { InviteLink } from '@/components/ui/invite-link'
import { IosListGroup, IosListRow } from '@/components/ui/ios-list'
import { PlusIcon, HeaderIconButton, GearIcon } from '@/components/ui/header-icon-button'
import { GroupSettingsSheet } from '@/components/groups/group-settings-sheet'
import { PlayerSheet } from '@/components/groups/player-sheet'
import { PlayerAvatar } from '@/components/games/player-avatar'
import { CashIcon, GOLD, TrophyIcon } from '@/components/home/home-bits'
import { EveningCard } from '@/components/tournament/evening-card'
import { eveningsToClose } from '@/lib/calculations/night'
import { toNightGames } from '@/lib/db/night'
import { WinPodium } from '@/components/groups/win-podium'
import { Loading } from '@/components/ui/loading'
import { createPlayerAction } from '@/app/actions/players'
import { generateGroupInviteLink } from '@/app/actions/invites'
import { archiveGroupAction } from '@/app/actions/groups'
import { getGroupInviteUrl } from '@/lib/site-url'
import { formatHour } from '@/lib/tournament/clock'
import { dayMonth, weekday } from '@/lib/tournament/setup'
import type { Locale } from '@/lib/i18n/types'
import type { TournamentOutcome, TournamentStatus } from '@/lib/db/tournaments'
import type {
  Player,
  Game,
  Group,
  PlayerGroupStats,
  GroupWinRecord,
  Currency,
} from '@/lib/domain/types'

/** Day before month in both languages, as everywhere in the app. */
const dateTag = (locale: Locale) => (locale === 'en' ? 'en-GB' : 'he-IL')

/** `games.date` is a UTC day, whatever the viewer's time zone. */
function formatGameDate(iso: string, locale: Locale): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleDateString(dateTag(locale), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

interface GroupDetailClientProps {
  groupId: string
  group: Group
  initialPlayers: Player[]
  initialGames: Game[]
  /** Where each open tournament stands, by game id. */
  tournaments: Record<string, TournamentStatus>
  /** How each closed tournament ended, by game id. */
  outcomes: Record<string, TournamentOutcome>
  /** Games that were settled together, as one evening. */
  evenings: string[][]
  playerStats: PlayerGroupStats[]
  winRecords: GroupWinRecord[]
  winRecordPlayers: Player[]
  currentUserId: string | null
}

export default function GroupDetailClient({
  groupId,
  group: initialGroup,
  initialPlayers,
  initialGames,
  tournaments,
  outcomes,
  evenings,
  playerStats,
  winRecords,
  winRecordPlayers,
  currentUserId,
}: GroupDetailClientProps) {
  const { t, locale } = useLocale()
  const router = useRouter()
  const [group, setGroup] = useState<Group>(initialGroup)
  const [showSettings, setShowSettings] = useState(false)
  const [players, setPlayers] = useState<Player[]>(initialPlayers)
  const [showAddPlayer, setShowAddPlayer] = useState(false)
  const [playerName, setPlayerName] = useState('')
  const [saving, setSaving] = useState(false)
  const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null)
  const [inviteUrl, setInviteUrl] = useState<string | null>(null)
  const [showInvite, setShowInvite] = useState(false)
  const [generatingInvite, setGeneratingInvite] = useState(false)
  const [showArchive, setShowArchive] = useState(false)

  const isOwner = currentUserId === group.owner_id
  // Groups that predate migration 035 behave as "everyone may remove".
  const canRemovePlayers = isOwner || group.members_can_remove_players !== false

  const statsByPlayer = useMemo(
    () => new Map(playerStats.map((s) => [s.player_id, s])),
    [playerStats],
  )

  // Win records can reference temporary players who never joined the group
  // roster, so their names are merged in on top of the roster names.
  const playerNames = useMemo(() => {
    const names = new Map(winRecordPlayers.map((p) => [p.id, p.display_name]))
    for (const p of players) names.set(p.id, p.display_name)
    return names
  }, [players, winRecordPlayers])

  const activeGames = initialGames.filter((g) => g.status === 'active')
  // A table that was closed but never saved to history used to match neither
  // list — not active, and not `closed && finalized_at` — so it dropped off
  // this screen entirely and looked deleted. That is the state the app lands
  // in whenever a game is reopened and then re-closed without tapping
  // share-and-save, which is easy to do by accident. They get their own
  // section so they are impossible to miss and one tap from being saved.
  const openNights = eveningsToClose(toNightGames(initialGames, new Map(Object.entries(tournaments))))
  const inOpenNight = new Set(openNights.flat().map((g) => g.id))
  const unsavedGames = initialGames.filter(
    (g) => g.status === 'closed' && !g.finalized_at && !inOpenNight.has(g.id),
  )
  const historyGames = initialGames.filter((g) => g.status === 'closed' && g.finalized_at)
  // A joined evening is one row, where its latest game would have been.
  const history = historyGames.flatMap((g) => {
    const together = evenings.find((ids) => ids.includes(g.id))
    if (!together) return [[g]]
    const all = historyGames.filter((x) => together.includes(x.id))
    return all[0].id === g.id ? [all] : []
  })
  const defaultCurrency = (initialGames[0]?.currency ?? 'ILS') as Currency

  const selectedPlayerCanViewPrivate =
    !!selectedPlayer &&
    !!currentUserId &&
    selectedPlayer.linked_user_id === currentUserId

  const handleAddPlayer = async () => {
    if (!playerName.trim() || saving) return
    setSaving(true)
    try {
      const player = await createPlayerAction(groupId, playerName.trim())
      setPlayers((prev) => [...prev, player])
      setPlayerName('')
      setShowAddPlayer(false)
    } catch (err) {
      console.error('Failed to add player:', err)
    } finally {
      setSaving(false)
    }
  }

  async function handleGenerateInvite() {
    setGeneratingInvite(true)
    try {
      const { token } = await generateGroupInviteLink(groupId, { role: 'member' })
      setInviteUrl(getGroupInviteUrl(token))
    } catch (err) {
      console.error('Failed to generate invite:', err)
    } finally {
      setGeneratingInvite(false)
    }
  }

  async function handleArchiveGroup() {
    await archiveGroupAction(groupId)
    router.push('/groups')
  }

  return (
    <>
      <PageHeader
        title={group.name}
        showBack
        action={
          <HeaderIconButton
            label={t.groups.settings}
            onClick={() => setShowSettings(true)}
          >
            <GearIcon />
          </HeaderIconButton>
        }
      />

      <main className="flex-1 px-4 py-4 flex flex-col gap-3 overflow-y-auto min-h-0">
        <section className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={players.length < 2}
            onClick={() => router.push(`/groups/${groupId}/games/new`)}
            className="flex items-center justify-center gap-2 rounded-[10px] font-bold text-base text-black active:opacity-85 transition-opacity min-h-14 disabled:opacity-40"
            style={{ background: GOLD }}
          >
            <CashIcon className="w-5 h-5" />
            {t.home.cashTable}
          </button>
          <button
            type="button"
            disabled={players.length < 2}
            onClick={() => router.push(`/groups/${groupId}/tournaments/new`)}
            className="flex items-center justify-center gap-2 rounded-[10px] font-bold text-base text-accent border border-accent/55 bg-accent/[0.06] active:bg-accent/15 transition-colors min-h-14 disabled:opacity-40"
          >
            <TrophyIcon className="w-5 h-5" />
            {t.tour.newTitle}
          </button>
          {players.length < 2 && (
            <p className="col-span-2 text-sm text-text-secondary text-center">{t.groups.needTwoToPlay}</p>
          )}
          <button
            type="button"
            onClick={() => setShowAddPlayer(true)}
            className="flex flex-row items-center justify-center gap-2 py-3 px-2 rounded-[10px] border border-border bg-surface text-[14px] font-medium text-text-primary active:bg-surface-elevated transition-colors min-h-[48px] whitespace-nowrap"
          >
            <PlusIcon className="w-[18px] h-[18px] text-accent shrink-0" />
            <span className="truncate">{t.players.addPlayer}</span>
          </button>
          <button
            type="button"
            onClick={() => { setShowInvite(true); if (!inviteUrl) handleGenerateInvite() }}
            className="flex flex-row items-center justify-center gap-2 py-3 px-2 rounded-[10px] border border-border bg-surface text-[14px] font-medium text-text-primary active:bg-surface-elevated transition-colors min-h-[48px] whitespace-nowrap"
          >
            <LinkIcon />
            <span className="truncate">{t.invites.inviteToGroup}</span>
          </button>
        </section>

        {activeGames.length > 0 && (
          <section>
            <p className="text-xs font-semibold text-text-muted mb-3 uppercase tracking-wider">
              {t.game.activeGames}
            </p>
            <IosListGroup>
              {activeGames.map((g) => (
                <IosListRow
                  key={g.id}
                  href={`/groups/${groupId}/games/${g.id}`}
                  className="py-3.5 min-h-[56px]"
                  leading={<KindIcon kind={g.kind} />}
                  trailing={<ActiveBadge tournament={tournaments[g.id]} />}
                >
                  <p className="text-[17px] font-medium text-text-primary truncate leading-snug">
                    {g.name}
                  </p>
                  <p className="text-xs text-text-muted mt-0.5">
                    {formatGameDate(g.date ?? g.created_at, locale)}
                  </p>
                </IosListRow>
              ))}
            </IosListGroup>
          </section>
        )}

        {openNights.map((night) => (
          <section key={night[0].id}>
            <p className="text-xs font-semibold text-text-muted mb-3 uppercase tracking-wider">
              {t.tour.eveningNow}
            </p>
            <EveningCard groupId={groupId} games={night} />
          </section>
        ))}

        {unsavedGames.length > 0 && (
          <section>
            <p className="text-xs font-semibold text-warning mb-3 uppercase tracking-wider">
              {t.game.unsavedGames}
            </p>
            <IosListGroup>
              {unsavedGames.map((g) => (
                <IosListRow
                  key={g.id}
                  href={`/groups/${groupId}/games/${g.id}/results`}
                  className="py-3.5 min-h-[56px]"
                  leading={<KindIcon kind={g.kind} />}
                  trailing={
                    <span className="text-xs font-medium text-warning shrink-0">
                      {t.game.notSavedYet}
                    </span>
                  }
                >
                  <p className="text-[17px] font-medium text-text-primary truncate leading-snug">
                    {g.name}
                  </p>
                  <p className="text-xs text-text-muted mt-0.5">
                    {formatGameDate(g.date ?? g.created_at, locale)}
                  </p>
                </IosListRow>
              ))}
            </IosListGroup>
            <p className="text-xs text-text-muted mt-2 px-1">
              {t.game.unsavedGamesHint}
            </p>
          </section>
        )}

        <section className="pt-2">
          <p className="text-xs font-semibold text-text-muted mb-3 uppercase tracking-wider">
            {t.groups.podiumTitle}
          </p>
          <WinPodium
            records={winRecords}
            playerNames={playerNames}
            currency={defaultCurrency}
          />
        </section>

        {players.length === 0 ? (
          <p className="text-sm text-text-muted text-center py-6">{t.common.noData}</p>
        ) : (
          <IosListGroup>
            {players.map((p) => (
              <IosListRow
                key={p.id}
                onClick={() => setSelectedPlayer(p)}
                leading={
                  <PlayerAvatar
                    playerId={p.linked_user_id ?? p.id}
                    imageUrl={p.avatar_url ?? null}
                    name={p.display_name}
                    size={44}
                  />
                }
              >
                <div className="flex items-center gap-2">
                  <span className="font-medium text-text-primary truncate">
                    {p.display_name}
                  </span>
                  {!!p.linked_user_id && (
                    <div className="w-1.5 h-1.5 rounded-full bg-positive shrink-0" />
                  )}
                </div>
              </IosListRow>
            ))}
          </IosListGroup>
        )}

        {historyGames.length > 0 && (
          <section>
            <p className="text-xs font-semibold text-text-muted mb-3 uppercase tracking-wider">
              {t.game.gameHistory}
            </p>
            <IosListGroup>
              {history.map((games) => (
                <IosListRow
                  key={games[0].id}
                  href={`/groups/${groupId}/games/${games[0].id}/${games.length > 1 ? 'evening' : 'results'}`}
                  leading={
                    <div className="w-11 h-11 rounded-full bg-surface-elevated border border-border flex items-center justify-center shrink-0">
                      <span className="text-sm text-text-secondary font-medium leading-none tabular-nums">
                        {new Date(games[0].date).toLocaleDateString(dateTag(locale), { day: '2-digit', month: '2-digit', timeZone: 'UTC' })}
                      </span>
                    </div>
                  }
                  trailing={
                    <span className="flex items-center gap-2">
                      {games.some((g) => g.kind !== 'tournament') && <KindIcon />}
                      {games.some((g) => g.kind === 'tournament') && <KindIcon kind="tournament" />}
                    </span>
                  }
                >
                  <p className="font-medium text-text-primary text-base truncate">{games.map((g) => g.name).join(' · ')}</p>
                  {games.map((g) => outcomes[g.id] && <Places key={g.id} outcome={outcomes[g.id]} names={playerNames} />)}
                </IosListRow>
              ))}
            </IosListGroup>
          </section>
        )}

        {isOwner && (
          <section className="mt-auto pt-8 pb-2">
            <button
              type="button"
              onClick={() => setShowArchive(true)}
              className="w-full py-3 rounded-[10px] border border-negative/30 bg-negative/5 text-[14px] font-medium text-negative active:bg-negative/10 transition-colors min-h-[44px]"
            >
              {t.groups.archiveGroup}
            </button>
          </section>
        )}
      </main>

      <BottomSheet
        open={showAddPlayer}
        onClose={() => setShowAddPlayer(false)}
        title={t.players.addPlayer}
      >
        <div className="flex flex-col gap-4">
          <Input
            label={t.players.playerName}
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            autoFocus
          />
          <Button fullWidth onClick={handleAddPlayer} disabled={!playerName.trim() || saving}>
            {saving ? t.common.loading : t.players.addPlayer}
          </Button>
        </div>
      </BottomSheet>

      <BottomSheet
        open={showInvite}
        onClose={() => setShowInvite(false)}
        title={t.invites.inviteToGroup}
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-secondary">{t.invites.inviteToGroupDesc}</p>
          {generatingInvite ? (
            <div className="flex justify-center py-4"><Loading /></div>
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

      <PlayerSheet
        player={selectedPlayer}
        stats={selectedPlayer ? statsByPlayer.get(selectedPlayer.id) : undefined}
        currency={defaultCurrency}
        groupId={groupId}
        currentUserId={currentUserId}
        canViewPrivate={selectedPlayerCanViewPrivate}
        canRemove={canRemovePlayers}
        onClose={() => setSelectedPlayer(null)}
        onPlayerLinked={(linked) => {
          setPlayers((prev) =>
            prev.map((p) => (p.id === linked.id ? linked : p)),
          )
          setSelectedPlayer(linked)
        }}
        onPlayerRemoved={(playerId) => {
          setPlayers((prev) => prev.filter((p) => p.id !== playerId))
          setSelectedPlayer(null)
        }}
      />

      <GroupSettingsSheet
        open={showSettings}
        onClose={() => setShowSettings(false)}
        group={group}
        isOwner={isOwner}
        onSaved={(next) => {
          setGroup(next)
          router.refresh()
        }}
      />

      <ConfirmSheet
        open={showArchive}
        onClose={() => setShowArchive(false)}
        title={t.groups.archiveGroup}
        message={t.groups.archiveGroupWarning}
        confirmLabel={t.groups.archiveGroupConfirm}
        onConfirm={handleArchiveGroup}
        requireTyping={group.name}
      />
    </>
  )
}

/** Banknotes for a cash table, a cup for a tournament. */
function KindIcon({ kind }: { kind?: Game['kind'] }) {
  return kind === 'tournament' ? (
    <TrophyIcon className="w-6 h-6 text-accent shrink-0" />
  ) : (
    <CashIcon className="w-6 h-6 text-positive shrink-0" />
  )
}

/** The first three of a tournament, or those who split it. */
function Places({ outcome, names }: { outcome: TournamentOutcome; names: Map<string, string> }) {
  const { t } = useLocale()
  const name = (id: string) => names.get(id) ?? ''
  if (outcome.split.length > 0) {
    return (
      <p className="text-[15px] text-text-secondary truncate">
        {outcome.winnerId && `🏆 ${name(outcome.winnerId)} · `}
        {t.tour.deal.split}: {outcome.split.filter((id) => id !== outcome.winnerId).map(name).join(', ')}
      </p>
    )
  }
  return (
    <p className="text-[15px] text-text-secondary flex gap-x-2.5 min-w-0">
      {outcome.order.slice(0, 3).map((id, i) => (
        <span key={id} className="min-w-0 truncate">
          {['🥇', '🥈', '🥉'][i]} {name(id)}
        </span>
      ))}
    </p>
  )
}

/** Being played now, waiting to start, or planned for a day and an hour. */
function ActiveBadge({ tournament }: { tournament?: TournamentStatus }) {
  // The planned hour is the viewer's, so it waits for mount.
  const { t, locale } = useLocale()
  const [now, setNow] = useState<number | null>(null)
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setNow(Date.now()), [])
  if (tournament?.state === 'finished') {
    return <span className="text-sm font-medium text-warning shrink-0">{t.game.notSavedYet}</span>
  }
  if (tournament?.state === 'lobby') {
    const at = tournament.scheduledAt ? new Date(tournament.scheduledAt) : null
    const planned = now && at && at.getTime() > now
    return (
      <span className="shrink-0 text-sm font-medium text-accent tabular-nums">
        {planned
          ? `${at.getTime() - now < 6 * 86_400_000 ? weekday(at, locale) : dayMonth(at)} ${formatHour(at.getTime())}`
          : t.tour.waiting}
      </span>
    )
  }
  return (
    <span className="flex items-center gap-1.5 shrink-0">
      <span className="w-1.5 h-1.5 rounded-full bg-positive animate-pulse" />
      <span className="text-sm font-medium text-positive">{t.game.activeNow}</span>
    </span>
  )
}

function LinkIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      className="w-[18px] h-[18px] shrink-0 text-accent"
      aria-hidden
    >
      <path d="M6.5 9.5 9.5 6.5" />
      <path d="M8.5 3.5h4v4" />
      <path d="M12.5 3.5 6.5 9.5" />
      <path d="M3.5 6.5v6h6" />
    </svg>
  )
}
