import { notFound } from 'next/navigation'
import { BottomNav } from '@/components/layout/bottom-nav'
import GroupsClient, { type HomeData } from '@/app/(protected)/groups/groups-client'
import type { HomePlayer } from '@/components/home/group-stats'
import { buildLevels } from '@/lib/tournament/structure'
import type { TournamentState } from '@/lib/tournament/types'
import { buildBoard, summarizeNight, type Night } from '@/lib/display/home-board'

// Development only: the real group home, filled with made-up data, so the
// design can be reviewed without signing in. Never served in production.
// /dev-preview/home?state=idle|live|tour|both|new&groups=1|2&table=1&elsewhere=1

const names = ['רועי', 'דני', 'אבי', 'יוסי', 'משה', 'עידו', 'גל', 'טל', 'שחר', 'נדב']
const players: HomePlayer[] = names.map((name, i) => ({
  id: `p${i}`,
  name,
  avatarSeed: `preview-player-${i * 7 + 3}`,
  imageUrl: null,
  linked: i % 3 !== 2,
}))

const n = (gameId: string, date: string, kind: Night['kind'], results: [number, number, number][]): Night => ({
  gameId,
  date,
  kind,
  results: results.map(([p, net, buyIn]) => ({ playerId: `p${p}`, net, buyIn })),
})

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

// Newest first.
const nights: Night[] = [
  n('g9', '2026-12-14', 'cash', [[1, 420, 200], [0, 150, 200], [2, -230, 300], [3, -190, 250], [4, -150, 150], [5, 0, 100]]),
  n('g8', '2026-12-07', 'tournament', [[0, 650, 100], [1, 150, 200], [2, -100, 100], [3, -200, 200], [6, -100, 100]]),
  n('g7', '2026-11-30', 'cash', [[1, 310, 150], [2, 240, 200], [0, -120, 250], [4, -230, 300], [5, -200, 200]]),
  n('g6', '2026-11-23', 'cash', [[1, 140, 100], [0, 540, 150], [3, -380, 400], [4, -300, 300]]),
  n('g5', '2026-11-16', 'cash', [[0, 820, 200], [1, -260, 300], [2, 190, 150], [3, -450, 450], [4, -300, 300]]),
  n('g4', '2026-11-09', 'cash', [[0, 950, 100], [1, -300, 400], [2, 110, 150], [3, 240, 200], [4, -1000, 1100]]),
]

function previewTournament(): TournamentState {
  const levels = buildLevels(10_000, 15, 1, 10)
  return {
    server_now_ms: Date.now(),
    game_id: 'preview-tour',
    group_id: 'preview-group',
    name: 'טורניר חמישי 24/12',
    date: '2026-12-24',
    buy_in: 100,
    currency: 'ILS',
    state: 'running',
    version: 1,
    elapsed_ms: 51 * 60_000 + 18_000,
    running: true,
    scheduled_at: null,
    started_at: ago(51),
    paused_at: null,
    finished_at: null,
    starting_stack: 10_000,
    rebuy_until_level: 4,
    rebuy_close_ms: 60 * 60_000,
    rebuy_open: true,
    payout_percents: null,
    show_pot_on_display: false,
    created_by: null,
    can_edit: true,
    players_left: 6,
    entries: 11,
    pot: 1100,
    prizes: [550, 330, 220],
    levels,
    players: names.slice(0, 9).map((_, i) => ({
      player_id: `p${i}`,
      entries: 1,
      out: i > 5,
      busted_at: null,
      place: null,
    })),
  }
}

export default async function HomePreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; groups?: string; table?: string; elsewhere?: string }>
}) {
  if (process.env.NODE_ENV === 'production') notFound()
  const { state = 'idle', groups = '2', table = '0', elsewhere = '0' } = await searchParams

  if (state === 'new') {
    return (
      <div className="flex flex-col min-h-dvh pb-[68px]">
        <GroupsClient initialGroups={[]} firstName="רועי" home={null} renderId="preview" />
        <BottomNav />
      </div>
    )
  }

  const cash = nights.filter((x) => x.kind === 'cash').slice(0, 5)
  const live = state === 'live' || state === 'both'
  const home: HomeData = {
    group: { id: 'preview-group', name: 'Poker Night' },
    chips: [
      { id: 'preview-group', name: 'Poker Night', live },
      ...(groups === '2' ? [{ id: 'preview-other', name: 'החבר׳ה מהמילואים', live: elsewhere === '1' }] : []),
    ],
    lastNightDate: '2026-12-14',
    players,
    roster: [],
    stats: [],
    currentUserId: null,
    canRemovePlayers: true,
    extraPlayers: [],
    live: [
      ...(live
        ? [{
            gameId: 'preview-live',
            kind: 'cash' as const,
            currency: 'ILS' as const,
            createdAt: ago(155),
            snapshot: { playerCount: 7, pot: 1250 },
            seatedIds: ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6'],
          }]
        : []),
      ...(state === 'both' || state === 'tour'
        ? [{ gameId: 'preview-tour', kind: 'tournament' as const, tournament: previewTournament() }]
        : []),
    ],
    evening: null,
    liveIds: [],
    liveElsewhere:
      elsewhere === '1'
        ? [{ gameId: 'preview-far', groupId: 'preview-other', groupName: 'החבר׳ה מהמילואים' }]
        : [],
    board: table === '1' ? buildBoard(cash) : null,
    boardNights: cash.length,
    recent: nights.slice(0, 5).map(summarizeNight),
  }

  return (
    <div className="flex flex-col min-h-dvh pb-[68px]">
      <GroupsClient initialGroups={[]} firstName="רועי" home={home} renderId="preview" />
      <BottomNav />
    </div>
  )
}
