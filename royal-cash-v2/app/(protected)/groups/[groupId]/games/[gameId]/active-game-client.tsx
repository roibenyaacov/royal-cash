'use client'

import {
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useOptimistic,
  useTransition,
} from 'react'
import { useRouter } from 'next/navigation'
import { useLocale } from '@/lib/i18n/locale-context'
import type { TranslationDict } from '@/lib/i18n/types'
import { ChevronForward } from '@/components/ui/chevron'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { PokerTable } from '@/components/games/poker-table'
import { AddPlayerToGameSheet } from '@/components/games/add-player-to-game-sheet'
import { ExpenseSheet, type ExpenseDraft } from '@/components/expenses/expense-sheet'
import { ExpenseListSheet } from '@/components/expenses/expense-list-sheet'
import { GameActivityLog } from '@/components/games/game-activity-log'
import { createClient } from '@/lib/supabase/client'
import { getGame, isGameGone, getGameRosterPlayers, getGamePlayers } from '@/lib/db/games'
import { getGroupPlayers } from '@/lib/db/players'
import { getGameBuyIns } from '@/lib/db/buy-ins'
import { getGameCashOuts } from '@/lib/db/cashouts'
import { getGameExpensesWithParticipants } from '@/lib/db/expenses'
import { getGameEvents } from '@/lib/db/game-events'
import { useGameRealtime } from '@/hooks/use-game-realtime'
import { useKeep, useKeptTable } from '@/hooks/use-kept-table'
import { sendAgainIfLost } from '@/lib/net/connection'
import { calcPlayerBuyIns } from '@/lib/calculations/buy-ins'
import {
  addDefaultBuyInAction,
  setPlayerBuyInCountAction,
  addBuyInAction,
  removeBuyInAction,
  setCashOutAction,
  clearCashOutAction,
  setGameManagersAction,
  renameGameAction,
  setSeatOrderAction,
  addExpenseAction,
  updateExpenseAction,
  deleteExpenseAction,
  seatPlayersAction,
  addNewPlayerToGameAction,
  deleteGameAction,
} from '@/app/actions/games'
import { ConfirmSheet } from '@/components/ui/confirm-sheet'
import { PlayerManageSheet } from '@/components/games/player-manage-sheet'
import { GameSettingsSheet } from '@/components/games/game-settings-sheet'
import { HeaderIconButton, GearIcon } from '@/components/ui/header-icon-button'
import type {
  Game,
  Player,
  BuyIn,
  CashOut,
  Expense,
  ExpenseParticipant,
  ExpenseSplitType,
  GameEvent,
} from '@/lib/domain/types'

interface ActiveGameClientProps {
  /** New in every server render; see useKeptTable. */
  renderId: string
  groupId: string
  gameId: string
  initialGame: Game
  initialPlayers: Player[]
  initialAllGroupPlayers: Player[]
  initialBuyIns: BuyIn[]
  initialCashOuts: CashOut[]
  initialExpenses: Expense[]
  initialExpenseParticipants: ExpenseParticipant[]
  initialEvents: GameEvent[]
  initialManagerPlayerIds: string[]
  currentUserId: string | null
  currentUserPlayerId: string | null
}

// ---------------------------------------------------------------------------
// Optimistic state + reducer
//
// Every game-mutating handler dispatches an OptimisticAction inside a
// React transition. The reducer applies the action against the latest
// authoritative serverState; the displayed `optimisticState` is the
// composition of all pending updates. When the transition ends, that
// update is removed from the pending queue and only the real serverState
// remains.
// ---------------------------------------------------------------------------

type ServerState = {
  players: Player[]
  allGroupPlayers: Player[]
  managerPlayerIds: string[]
  buyIns: BuyIn[]
  cashOuts: CashOut[]
  expenses: Expense[]
  expenseParticipants: ExpenseParticipant[]
  events: GameEvent[]
}

type OptimisticAction =
  | { type: 'add_buy_ins'; buyIns: BuyIn[]; events: GameEvent[] }
  | {
      type: 'remove_buy_in'
      buyInId: string
      removeEvent: GameEvent
      alsoRemovePlayerId?: string
      playerRemovedEvent?: GameEvent
    }
  | {
      type: 'add_existing_player'
      player: Player
      buyIn: BuyIn | null
      event: GameEvent | null
    }
  | {
      type: 'add_new_player'
      player: Player
      addToGroupRoster: boolean
      buyIn: BuyIn | null
      event: GameEvent | null
    }
  | {
      type: 'add_expense'
      expense: Expense
      participants: ExpenseParticipant[]
      event: GameEvent
    }
  | {
      type: 'update_expense'
      expense: Expense
      participants: ExpenseParticipant[]
      event: GameEvent
    }
  | { type: 'delete_expense'; expenseId: string; event: GameEvent }
  | { type: 'set_cash_out'; cashOut: CashOut }
  | { type: 'clear_cash_out'; playerId: string }
  | { type: 'set_managers'; managerPlayerIds: string[] }
  | { type: 'reorder_players'; orderedIds: string[] }

function optimisticReducer(
  state: ServerState,
  action: OptimisticAction,
): ServerState {
  switch (action.type) {
    case 'add_buy_ins': {
      // Dedupe by id: the optimistic rows carry the same id the server will
      // persist, so once the real/refetched row lands the optimistic twin is
      // a no-op instead of stacking a second buy-in on top (the overshoot bug).
      let buyIns = state.buyIns
      for (const b of action.buyIns) buyIns = appendUnique(buyIns, b)
      let events = state.events
      for (const e of action.events) events = prependUnique(events, e)
      return { ...state, buyIns, events }
    }
    case 'remove_buy_in': {
      const newBuyIns = state.buyIns.filter((b) => b.id !== action.buyInId)
      const eventsAfterRemove = [action.removeEvent, ...state.events]
      const events = action.playerRemovedEvent
        ? [action.playerRemovedEvent, ...eventsAfterRemove]
        : eventsAfterRemove
      const players = action.alsoRemovePlayerId
        ? state.players.filter((p) => p.id !== action.alsoRemovePlayerId)
        : state.players
      return { ...state, buyIns: newBuyIns, events, players }
    }
    case 'add_existing_player': {
      const alreadyHas = state.players.some((p) => p.id === action.player.id)
      return {
        ...state,
        players: alreadyHas ? state.players : [...state.players, action.player],
        buyIns: action.buyIn
          ? appendUnique(state.buyIns, action.buyIn)
          : state.buyIns,
        events: action.event
          ? prependUnique(state.events, action.event)
          : state.events,
      }
    }
    case 'add_new_player':
      return {
        ...state,
        players: [...state.players, action.player],
        allGroupPlayers: action.addToGroupRoster
          ? [...state.allGroupPlayers, action.player]
          : state.allGroupPlayers,
        buyIns: action.buyIn
          ? appendUnique(state.buyIns, action.buyIn)
          : state.buyIns,
        events: action.event
          ? prependUnique(state.events, action.event)
          : state.events,
      }
    case 'add_expense':
      return {
        ...state,
        expenses: [...state.expenses, action.expense],
        expenseParticipants: [
          ...state.expenseParticipants,
          ...action.participants,
        ],
        events: [action.event, ...state.events],
      }
    case 'update_expense': {
      // The split is replaced wholesale rather than diffed, matching what
      // update_expense_atomic does in Postgres: every participant row for
      // this expense goes, the new set lands.
      const others = state.expenseParticipants.filter(
        (p) => p.expense_id !== action.expense.id,
      )
      return {
        ...state,
        expenses: state.expenses.map((e) =>
          e.id === action.expense.id ? action.expense : e,
        ),
        expenseParticipants: [...others, ...action.participants],
        events: prependUnique(state.events, action.event),
      }
    }
    case 'delete_expense':
      return {
        ...state,
        expenses: state.expenses.filter((e) => e.id !== action.expenseId),
        expenseParticipants: state.expenseParticipants.filter(
          (p) => p.expense_id !== action.expenseId,
        ),
        events: prependUnique(state.events, action.event),
      }
    case 'reorder_players':
      return { ...state, players: applyOrder(state.players, action.orderedIds) }
    case 'set_cash_out': {
      // Cash-out is unique per (game, player) — replace any existing row for
      // the player rather than appending, so it never doubles up.
      const others = state.cashOuts.filter(
        (c) => c.player_id !== action.cashOut.player_id,
      )
      return { ...state, cashOuts: [...others, action.cashOut] }
    }
    case 'clear_cash_out':
      return {
        ...state,
        cashOuts: state.cashOuts.filter((c) => c.player_id !== action.playerId),
      }
    case 'set_managers':
      return { ...state, managerPlayerIds: action.managerPlayerIds }
  }
}

// ---------------------------------------------------------------------------

const pendingId = () => `pending:${crypto.randomUUID()}`

// Realtime can refetch + replace serverState in between an action firing
// and the action's response landing. These helpers make sure we don't
// duplicate a row that the refetch already wrote.
function appendUnique<T extends { id: string }>(arr: T[], item: T): T[] {
  return arr.some((x) => x.id === item.id) ? arr : [...arr, item]
}

function prependUnique<T extends { id: string }>(arr: T[], item: T): T[] {
  return arr.some((x) => x.id === item.id) ? arr : [item, ...arr]
}

/**
 * Reorders the roster to match a new seating arrangement.
 *
 * `orderedIds` only covers the seats that are actually on the table —
 * players sitting at zero buy-ins are not shown and so are not dragged.
 * They keep their relative order and stay after the arranged ones, which
 * is also how the server sorts them.
 */
function applyOrder(players: Player[], orderedIds: string[]): Player[] {
  const byId = new Map(players.map((p) => [p.id, p]))
  const arranged = orderedIds
    .map((id) => byId.get(id))
    .filter((p): p is Player => p !== undefined)
  const arrangedIds = new Set(arranged.map((p) => p.id))
  const rest = players.filter((p) => !arrangedIds.has(p.id))
  return [...arranged, ...rest]
}

function getBuyInErrorMessage(err: unknown, t: TranslationDict): string | null {
  if (
    err instanceof Error &&
    err.message === 'cannot_remove_player_with_expenses'
  ) {
    return t.players.cannotRemoveWithExpenses
  }
  return null
}

/**
 * Turns a failed expense edit into something the user can act on.
 *
 * The one case worth naming is a missing migration 030, because the fix is
 * "apply the migration", not "try again" — everything else collapses into
 * the generic retry message.
 */
function getExpenseErrorMessage(err: unknown, fallback: string, t: TranslationDict): string {
  if (
    err instanceof Error &&
    err.message === 'expense_edit_needs_migration'
  ) {
    return t.expenses.editNeedsMigration
  }
  return fallback
}

export default function ActiveGameClient({
  renderId,
  groupId,
  gameId,
  initialGame,
  initialPlayers,
  initialAllGroupPlayers,
  initialBuyIns,
  initialCashOuts,
  initialExpenses,
  initialExpenseParticipants,
  initialEvents,
  initialManagerPlayerIds,
  currentUserId,
  currentUserPlayerId,
}: ActiveGameClientProps) {
  const { t, dir } = useLocale()
  const router = useRouter()
  const { initial: kept, again, keep } = useKeptTable<{ game: Game; state: ServerState }>(renderId)
  const [game, setGame] = useState<Game>(kept?.game ?? initialGame)
  const [serverState, setServerState] = useState<ServerState>(kept?.state ?? {
    players: initialPlayers,
    allGroupPlayers: initialAllGroupPlayers,
    managerPlayerIds: initialManagerPlayerIds,
    buyIns: initialBuyIns,
    cashOuts: initialCashOuts,
    expenses: initialExpenses,
    expenseParticipants: initialExpenseParticipants,
    events: initialEvents,
  })
  useKeep(keep, { game, state: serverState })
  const [optimisticState, applyOptimistic] = useOptimistic(
    serverState,
    optimisticReducer,
  )
  // Pending flag gates the close button: leaving the table mid-write would
  // hand the close screen a pot that is still missing the last buy-ins.
  const [mutating, startTransition] = useTransition()
  const [closing, startClosing] = useTransition()

  const [showExpense, setShowExpense] = useState(false)
  const [showExpenseList, setShowExpenseList] = useState(false)
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null)
  const [expenseError, setExpenseError] = useState('')
  // A freshly opened table is empty — go straight to choosing who is here.
  const [showAddPlayer, setShowAddPlayer] = useState(
    () => initialPlayers.length === 0,
  )
  const [showDeleteGame, setShowDeleteGame] = useState(false)
  const [deletingGame, setDeletingGame] = useState(false)
  const [buyInError, setBuyInError] = useState('')
  const [managePlayerId, setManagePlayerId] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)

  const {
    players,
    allGroupPlayers,
    managerPlayerIds,
    buyIns,
    cashOuts,
    expenses,
    expenseParticipants,
    events,
  } = optimisticState

  // Who may manage the money. Empty managers list = everyone. The game creator
  // is always allowed (so the host can never lock themselves out).
  const canManage =
    managerPlayerIds.length === 0 ||
    currentUserId === game.created_by ||
    (currentUserPlayerId != null &&
      managerPlayerIds.includes(currentUserPlayerId))

  // Someone else deleted the table while it was open here.
  const [gone, setGone] = useState(false)
  const leaving = useRef(false)

  // Realtime + slow polling refreshes the authoritative serverState.
  const lastFetch = useRef(0)
  // Goes up with every write the server confirmed.
  const writes = useRef(0)
  const confirm = useCallback((update: (prev: ServerState) => ServerState) => {
    writes.current++
    setServerState(update)
  }, [])

  const fetchData = useCallback(async () => {
    const supabase = createClient()
    const turn = ++lastFetch.current
    try {
      // Again if a buy-in was saved while the answer was on its way: showing
      // that answer would take the buy-in off the table for a moment.
      for (let attempt = 0; attempt < 3; attempt++) {
        const writesBefore = writes.current
        const [
          gameData,
          gamePlayersData,
          rosterPlayers,
          allPlayers,
          buyInsData,
          cashOutsData,
          { expenses: expensesData, participants },
          eventsData,
        ] = await Promise.all([
          getGame(supabase, gameId),
          getGamePlayers(supabase, gameId),
          getGameRosterPlayers(supabase, gameId),
          getGroupPlayers(supabase, groupId),
          getGameBuyIns(supabase, gameId),
          getGameCashOuts(supabase, gameId),
          getGameExpensesWithParticipants(supabase, gameId),
          getGameEvents(supabase, gameId).catch(() => [] as GameEvent[]),
        ])

        if (gameData) setGame(gameData)
        else if (!leaving.current && (await isGameGone(supabase, gameId))) {
          setGone(true)
          return
        }
        // Closed, here or on another phone: the results are the screen to be on.
        if (gameData && gameData.status !== 'active' && !leaving.current) {
          leaving.current = true
          router.replace(`/groups/${groupId}/games/${gameId}/results`)
          return
        }
        // A newer read is on its way.
        if (turn !== lastFetch.current) return
        if (writesBefore !== writes.current) continue
        setServerState({
          players: rosterPlayers,
          allGroupPlayers: allPlayers,
          managerPlayerIds: gamePlayersData
            .filter((gp) => gp.is_manager)
            .map((gp) => gp.player_id),
          buyIns: buyInsData,
          cashOuts: cashOutsData,
          expenses: expensesData,
          expenseParticipants: participants,
          events: eventsData,
        })
        return
      }
    } catch (err) {
      console.error('Failed to refresh game:', err)
    }
  }, [gameId, groupId, router])

  useGameRealtime(gone ? null : gameId, fetchData, { refreshOnMount: again })

  // So that closing the game answers the tap at once.
  useEffect(() => {
    router.prefetch(`/groups/${groupId}/games/${gameId}/close`)
  }, [router, groupId, gameId])

  const visiblePlayers = useMemo(
    () => players.filter((p) => calcPlayerBuyIns(buyIns, p.id) > 0),
    [players, buyIns],
  )

  const cashOutByPlayer = useMemo(
    () => new Map(cashOuts.map((c) => [c.player_id, c])),
    [cashOuts],
  )

  const tableSeats = useMemo(
    () =>
      visiblePlayers.map((p) => ({
        id: p.id,
        name: p.display_name,
        avatarUrl: p.avatar_url ?? null,
        avatarSeed: p.linked_user_id ?? p.id,
        buyIns: buyIns.filter((b) => b.player_id === p.id),
        cashOut: cashOutByPlayer.get(p.id) ?? null,
      })),
    [visiblePlayers, buyIns, cashOutByPlayer],
  )

  const managePlayer = useMemo(
    () => players.find((p) => p.id === managePlayerId) ?? null,
    [players, managePlayerId],
  )
  const managePlayerBuyIns = useMemo(
    () =>
      managePlayerId
        ? buyIns.filter((b) => b.player_id === managePlayerId)
        : [],
    [buyIns, managePlayerId],
  )
  const managePlayerCashOut = managePlayerId
    ? cashOutByPlayer.get(managePlayerId) ?? null
    : null

  const playerNames = useMemo(
    () => new Map(visiblePlayers.map((p) => [p.id, p.display_name])),
    [visiblePlayers],
  )

  const playersNotInGame = useMemo(() => {
    const inGameIds = new Set(players.map((p) => p.id))
    return allGroupPlayers.filter((p) => !inGameIds.has(p.id))
  }, [players, allGroupPlayers])

  const playersAtZeroBuyIn = useMemo(
    () => players.filter((p) => calcPlayerBuyIns(buyIns, p.id) === 0),
    [players, buyIns],
  )

  // The expense currently open for correction, paired with its split. Derived
  // from the optimistic state rather than captured on tap, so a realtime
  // refresh that changes the expense is reflected in the open form.
  const editingExpense = useMemo<ExpenseDraft | null>(() => {
    if (!editingExpenseId) return null
    const expense = expenses.find((e) => e.id === editingExpenseId)
    if (!expense) return null
    return {
      expense,
      participants: expenseParticipants.filter(
        (p) => p.expense_id === editingExpenseId,
      ),
    }
  }, [editingExpenseId, expenses, expenseParticipants])

  // --- Handlers (optimistic) ------------------------------------------------

  const handleAddDefaultBuyIn = (playerId: string) => {
    setBuyInError('')
    const nowIso = new Date().toISOString()
    // Stable ids shared with the persisted rows — see optimisticReducer.
    const buyInId = crypto.randomUUID()
    const eventId = crypto.randomUUID()
    const optimisticBuyIn: BuyIn = {
      id: buyInId,
      game_id: gameId,
      player_id: playerId,
      amount: game.default_buy_in,
      created_by: '',
      created_at: nowIso,
      note: null,
    }
    const optimisticEvent: GameEvent = {
      id: eventId,
      game_id: gameId,
      event_type: 'buy_in_added',
      player_id: playerId,
      amount: game.default_buy_in,
      description: null,
      created_by: '',
      created_at: nowIso,
    }

    startTransition(async () => {
      applyOptimistic({
        type: 'add_buy_ins',
        buyIns: [optimisticBuyIn],
        events: [optimisticEvent],
      })
      try {
        const { buyIn, event } = await sendAgainIfLost(() =>
          addDefaultBuyInAction(gameId, playerId, game.default_buy_in, {
            buyInId,
            eventId,
          }),
        )
        confirm((prev) => ({
          ...prev,
          buyIns: appendUnique(prev.buyIns, buyIn),
          events: prependUnique(prev.events, event),
        }))
      } catch (err) {
        const msg = getBuyInErrorMessage(err, t)
        if (msg) setBuyInError(msg)
        else console.error('Failed to add buy-in:', err)
        void fetchData()
      }
    })
  }

  const handleRemoveDefaultBuyIn = (playerId: string) => {
    setBuyInError('')

    const matching = optimisticState.buyIns
      .filter(
        (b) => b.player_id === playerId && b.amount === game.default_buy_in,
      )
      .slice()
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
    const targetBuyIn = matching[0]
    if (!targetBuyIn) return

    const remainingForPlayer = optimisticState.buyIns.filter(
      (b) => b.player_id === playerId && b.id !== targetBuyIn.id,
    )
    const willDropPlayer = remainingForPlayer.length === 0

    const nowIso = new Date().toISOString()
    const optimisticRemoveEvent: GameEvent = {
      id: pendingId(),
      game_id: gameId,
      event_type: 'buy_in_removed',
      player_id: playerId,
      amount: game.default_buy_in,
      description: null,
      created_by: '',
      created_at: nowIso,
    }
    const optimisticPlayerRemovedEvent: GameEvent | undefined = willDropPlayer
      ? {
          id: pendingId(),
          game_id: gameId,
          event_type: 'buy_in_removed',
          player_id: playerId,
          amount: null,
          description: 'הוסר מהשולחן',
          created_by: '',
          created_at: nowIso,
        }
      : undefined

    startTransition(async () => {
      applyOptimistic({
        type: 'remove_buy_in',
        buyInId: targetBuyIn.id,
        removeEvent: optimisticRemoveEvent,
        alsoRemovePlayerId: willDropPlayer ? playerId : undefined,
        playerRemovedEvent: optimisticPlayerRemovedEvent,
      })

      try {
        // By id, so that sending it twice can't take off two buy-ins.
        const result = await sendAgainIfLost(() =>
          removeBuyInAction(gameId, targetBuyIn.id),
        )
        if (!result) return void fetchData()
        confirm((prev) => {
          const eventsAfterRemove = prependUnique(prev.events, result.removeEvent)
          const events = result.playerRemoved
            ? prependUnique(eventsAfterRemove, result.playerRemoved.event)
            : eventsAfterRemove
          return {
            ...prev,
            buyIns: prev.buyIns.filter((b) => b.id !== result.removedBuyIn.id),
            events,
            players: result.playerRemoved
              ? prev.players.filter((p) => p.id !== playerId)
              : prev.players,
          }
        })
      } catch (err) {
        const msg = getBuyInErrorMessage(err, t)
        if (msg) setBuyInError(msg)
        else console.error('Failed to remove buy-in:', err)
        void fetchData()
      }
    })
  }

  // The count-input is rare and the server fires N internal ops, so we
  // optimistically apply the diff and then refetch once for canonical IDs.
  const handleSetBuyInCount = (playerId: string, count: number) => {
    setBuyInError('')

    const matchingBuyIns = optimisticState.buyIns.filter(
      (b) => b.player_id === playerId && b.amount === game.default_buy_in,
    )
    const currentCount = matchingBuyIns.length
    const diff = count - currentCount
    if (diff === 0) return

    const nowIso = new Date().toISOString()

    // Stable id pairs for the rows we're about to add, shared with the server.
    const addIds =
      diff > 0
        ? Array.from({ length: diff }, () => ({
            buyInId: crypto.randomUUID(),
            eventId: crypto.randomUUID(),
          }))
        : []

    startTransition(async () => {
      if (diff > 0) {
        const newBuyIns: BuyIn[] = []
        const newEvents: GameEvent[] = []
        for (let i = 0; i < diff; i++) {
          newBuyIns.push({
            id: addIds[i].buyInId,
            game_id: gameId,
            player_id: playerId,
            amount: game.default_buy_in,
            created_by: '',
            created_at: nowIso,
            note: null,
          })
          newEvents.push({
            id: addIds[i].eventId,
            game_id: gameId,
            event_type: 'buy_in_added',
            player_id: playerId,
            amount: game.default_buy_in,
            description: null,
            created_by: '',
            created_at: nowIso,
          })
        }
        applyOptimistic({
          type: 'add_buy_ins',
          buyIns: newBuyIns,
          events: newEvents,
        })
      } else {
        const sorted = matchingBuyIns
          .slice()
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
        for (let i = 0; i < Math.abs(diff); i++) {
          const target = sorted[i]
          if (!target) break
          const willDrop = count === 0 && i === sorted.length - 1
          applyOptimistic({
            type: 'remove_buy_in',
            buyInId: target.id,
            removeEvent: {
              id: pendingId(),
              game_id: gameId,
              event_type: 'buy_in_removed',
              player_id: playerId,
              amount: game.default_buy_in,
              description: null,
              created_by: '',
              created_at: nowIso,
            },
            alsoRemovePlayerId: willDrop ? playerId : undefined,
            playerRemovedEvent: willDrop
              ? {
                  id: pendingId(),
                  game_id: gameId,
                  event_type: 'buy_in_removed',
                  player_id: playerId,
                  amount: null,
                  description: 'הוסר מהשולחן',
                  created_by: '',
                  created_at: nowIso,
                }
              : undefined,
          })
        }
      }

      try {
        await setPlayerBuyInCountAction(
          gameId,
          playerId,
          count,
          game.default_buy_in,
          addIds,
        )
        // The action does N internal inserts/deletes — refetch to learn the
        // real IDs and reconcile any drift.
        await fetchData()
      } catch (err) {
        const msg = getBuyInErrorMessage(err, t)
        if (msg) setBuyInError(msg)
        else console.error('Failed to set buy-in count:', err)
        // The optimistic state will discard at transition end; refetch
        // to make sure displayed state matches reality after the error.
        void fetchData()
      }
    })
  }

  const handleAddExpense = (
    paidByPlayerId: string,
    amount: number,
    description: string,
    splitType: ExpenseSplitType,
    participants: { playerId: string; amountOwed: number }[],
  ) => {
    const nowIso = new Date().toISOString()
    const tempExpenseId = pendingId()
    const optimisticExpense: Expense = {
      id: tempExpenseId,
      game_id: gameId,
      paid_by_player_id: paidByPlayerId,
      amount,
      description,
      split_type: splitType,
      created_by: '',
      created_at: nowIso,
    }
    const optimisticParticipants: ExpenseParticipant[] = participants.map(
      (p) => ({
        id: pendingId(),
        expense_id: tempExpenseId,
        player_id: p.playerId,
        amount_owed: p.amountOwed,
      }),
    )
    const optimisticEvent: GameEvent = {
      id: pendingId(),
      game_id: gameId,
      event_type: 'expense_added',
      player_id: paidByPlayerId,
      amount,
      description: description.trim() || null,
      created_by: '',
      created_at: nowIso,
    }

    startTransition(async () => {
      applyOptimistic({
        type: 'add_expense',
        expense: optimisticExpense,
        participants: optimisticParticipants,
        event: optimisticEvent,
      })

      try {
        const result = await addExpenseAction(
          gameId,
          paidByPlayerId,
          amount,
          description,
          splitType,
          participants,
        )
        confirm((prev) => {
          const participantIds = new Set(
            prev.expenseParticipants.map((p) => p.id),
          )
          const newParticipants = result.participants.filter(
            (p) => !participantIds.has(p.id),
          )
          return {
            ...prev,
            expenses: appendUnique(prev.expenses, result.expense),
            expenseParticipants: [
              ...prev.expenseParticipants,
              ...newParticipants,
            ],
            events: prependUnique(prev.events, result.event),
          }
        })
      } catch (err) {
        console.error('Failed to add expense:', err)
        void fetchData()
      }
    })
  }

  const handleUpdateExpense = (
    expenseId: string,
    paidByPlayerId: string,
    amount: number,
    description: string,
    splitType: ExpenseSplitType,
    participants: { playerId: string; amountOwed: number }[],
  ) => {
    setExpenseError('')
    setEditingExpenseId(null)

    const existing = expenses.find((e) => e.id === expenseId)
    if (!existing) return

    const nowIso = new Date().toISOString()
    const optimisticExpense: Expense = {
      ...existing,
      paid_by_player_id: paidByPlayerId,
      amount,
      description,
      split_type: splitType,
    }
    const optimisticParticipants: ExpenseParticipant[] = participants.map(
      (p) => ({
        id: pendingId(),
        expense_id: expenseId,
        player_id: p.playerId,
        amount_owed: p.amountOwed,
      }),
    )
    const optimisticEvent: GameEvent = {
      id: pendingId(),
      game_id: gameId,
      event_type: 'expense_updated',
      player_id: paidByPlayerId,
      amount,
      description: description.trim() || null,
      created_by: '',
      created_at: nowIso,
    }

    startTransition(async () => {
      applyOptimistic({
        type: 'update_expense',
        expense: optimisticExpense,
        participants: optimisticParticipants,
        event: optimisticEvent,
      })

      try {
        const result = await updateExpenseAction(
          gameId,
          expenseId,
          paidByPlayerId,
          amount,
          description,
          splitType,
          participants,
        )
        confirm((prev) => ({
          ...prev,
          expenses: prev.expenses.map((e) =>
            e.id === result.expense.id ? result.expense : e,
          ),
          expenseParticipants: [
            ...prev.expenseParticipants.filter(
              (p) => p.expense_id !== result.expense.id,
            ),
            ...result.participants,
          ],
          events: prependUnique(prev.events, result.event),
        }))
      } catch (err) {
        console.error('Failed to update expense:', err)
        setExpenseError(getExpenseErrorMessage(err, t.expenses.editFailed, t))
        void fetchData()
      }
    })
  }

  const handleDeleteExpense = (expenseId: string) => {
    setExpenseError('')
    setEditingExpenseId(null)
    setShowExpenseList(false)

    const existing = expenses.find((e) => e.id === expenseId)
    if (!existing) return

    const optimisticEvent: GameEvent = {
      id: pendingId(),
      game_id: gameId,
      event_type: 'expense_removed',
      player_id: existing.paid_by_player_id,
      amount: existing.amount,
      description: existing.description,
      created_by: '',
      created_at: new Date().toISOString(),
    }

    startTransition(async () => {
      applyOptimistic({ type: 'delete_expense', expenseId, event: optimisticEvent })

      try {
        const result = await deleteExpenseAction(gameId, expenseId)
        confirm((prev) => ({
          ...prev,
          expenses: prev.expenses.filter((e) => e.id !== expenseId),
          expenseParticipants: prev.expenseParticipants.filter(
            (p) => p.expense_id !== expenseId,
          ),
          events: result.event
            ? prependUnique(prev.events, result.event)
            : prev.events,
        }))
      } catch (err) {
        console.error('Failed to delete expense:', err)
        setExpenseError(getExpenseErrorMessage(err, t.expenses.deleteFailed, t))
        void fetchData()
      }
    })
  }

  // Seat everyone who is actually here in one go: one action for all of them,
  // since actions run one after another.
  const handleAddExistingPlayers = (playerIds: string[]) => {
    setShowAddPlayer(false)
    const nowIso = new Date().toISOString()
    const amount = game.default_buy_in
    const seats = playerIds.flatMap((playerId) => {
      const player = optimisticState.allGroupPlayers.find((p) => p.id === playerId)
      return player
        ? [{ player, playerId, buyInId: crypto.randomUUID(), eventId: crypto.randomUUID() }]
        : []
    })
    if (seats.length === 0) return

    startTransition(async () => {
      for (const { player, playerId, buyInId, eventId } of seats) {
        applyOptimistic({
          type: 'add_existing_player',
          player,
          buyIn: {
            id: buyInId,
            game_id: gameId,
            player_id: playerId,
            amount,
            created_by: '',
            created_at: nowIso,
            note: null,
          },
          event: {
            id: eventId,
            game_id: gameId,
            event_type: 'buy_in_added',
            player_id: playerId,
            amount,
            description: 'הצטרפות למשחק',
            created_by: '',
            created_at: nowIso,
          },
        })
      }
      try {
        const result = await sendAgainIfLost(() =>
          seatPlayersAction(
            gameId,
            seats.map(({ playerId, buyInId, eventId }) => ({ playerId, buyInId, eventId })),
            amount,
          ),
        )
        confirm((prev) => ({
          ...prev,
          players: seats.reduce((list, seat) => appendUnique(list, seat.player), prev.players),
          buyIns: result.buyIns.reduce(appendUnique, prev.buyIns),
          events: result.events.reduce(prependUnique, prev.events),
        }))
        // Someone was seated from another phone meanwhile.
        if (result.buyIns.length < seats.length) void fetchData()
      } catch (err) {
        console.error('Failed to add players:', err)
        void fetchData()
      }
    })
  }

  const handleRenameGame = (name: string) => {
    const previous = game.name
    setGame((g) => ({ ...g, name }))
    renameGameAction(gameId, name).catch((err) => {
      console.error('Failed to rename game:', err)
      setGame((g) => ({ ...g, name: previous }))
    })
  }

  // "Re-add first buy-in to an at-zero player" reuses the +/+default flow.
  const handleAddBuyInToPlayer = (playerId: string) => {
    setShowAddPlayer(false)
    handleAddDefaultBuyIn(playerId)
  }

  const handleAddNewPlayer = (
    name: string,
    addToGroup: boolean,
    withBuyIn: boolean,
  ) => {
    setShowAddPlayer(false)

    const trimmedName = name.trim()
    if (!trimmedName) return

    // Guard against two players sharing a name on the same table.
    const normalized = trimmedName.replace(/\s+/g, ' ').toLowerCase()
    const nameTaken = optimisticState.players.some(
      (p) => p.display_name.trim().replace(/\s+/g, ' ').toLowerCase() === normalized,
    )
    if (nameTaken) return

    const nowIso = new Date().toISOString()
    // Generated here and sent to the server, so the optimistic player keeps
    // its identity once persisted. Without that the row is replaced by one
    // with a different id, which re-rolls anything derived from it (the
    // seat avatar) a few hundred milliseconds after it appears.
    const newPlayerId = crypto.randomUUID()

    const optimisticPlayer: Player = {
      id: newPlayerId,
      group_id: groupId,
      display_name: trimmedName,
      phone: null,
      linked_user_id: null,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
    }

    const buyInAmount = withBuyIn ? game.default_buy_in : 0
    // The player id is server-generated (temp until then), but the buy-in and
    // event ids are stable and shared with the server so they don't double up.
    const buyInId = crypto.randomUUID()
    const eventId = crypto.randomUUID()
    const optimisticBuyIn: BuyIn | null =
      buyInAmount > 0
        ? {
            id: buyInId,
            game_id: gameId,
            player_id: newPlayerId,
            amount: buyInAmount,
            created_by: '',
            created_at: nowIso,
            note: null,
          }
        : null

    const optimisticEvent: GameEvent | null =
      buyInAmount > 0
        ? {
            id: eventId,
            game_id: gameId,
            event_type: 'buy_in_added',
            player_id: newPlayerId,
            amount: buyInAmount,
            description: 'הצטרפות למשחק',
            created_by: '',
            created_at: nowIso,
          }
        : null

    startTransition(async () => {
      applyOptimistic({
        type: 'add_new_player',
        player: optimisticPlayer,
        addToGroupRoster: addToGroup,
        buyIn: optimisticBuyIn,
        event: optimisticEvent,
      })

      try {
        const result = await sendAgainIfLost(() =>
          addNewPlayerToGameAction(groupId, gameId, trimmedName, {
            addToGroup,
            initialBuyIn: buyInAmount,
            playerId: newPlayerId,
            buyInId,
            eventId,
          }),
        )
        confirm((prev) => ({
          ...prev,
          players: appendUnique(prev.players, result.player),
          allGroupPlayers: addToGroup
            ? appendUnique(prev.allGroupPlayers, result.player)
            : prev.allGroupPlayers,
          buyIns: result.buyIn
            ? appendUnique(prev.buyIns, result.buyIn)
            : prev.buyIns,
          events: result.event
            ? prependUnique(prev.events, result.event)
            : prev.events,
        }))
      } catch (err) {
        console.error('Failed to add new player:', err)
        void fetchData()
      }
    })
  }

  // Manual buy-in of any amount (from the per-player manage sheet). Shares the
  // stable-id optimistic path with the default +/− so it never overshoots.
  const handleAddCustomBuyIn = (playerId: string, amount: number) => {
    setBuyInError('')
    if (!Number.isInteger(amount) || amount <= 0) return

    const nowIso = new Date().toISOString()
    const buyInId = crypto.randomUUID()
    const eventId = crypto.randomUUID()
    const optimisticBuyIn: BuyIn = {
      id: buyInId,
      game_id: gameId,
      player_id: playerId,
      amount,
      created_by: '',
      created_at: nowIso,
      note: null,
    }
    const optimisticEvent: GameEvent = {
      id: eventId,
      game_id: gameId,
      event_type: 'buy_in_added',
      player_id: playerId,
      amount,
      description: null,
      created_by: '',
      created_at: nowIso,
    }

    startTransition(async () => {
      applyOptimistic({
        type: 'add_buy_ins',
        buyIns: [optimisticBuyIn],
        events: [optimisticEvent],
      })
      try {
        const { buyIn, event } = await sendAgainIfLost(() =>
          addBuyInAction(gameId, playerId, amount, undefined, {
            buyInId,
            eventId,
          }),
        )
        confirm((prev) => ({
          ...prev,
          buyIns: appendUnique(prev.buyIns, buyIn),
          events: prependUnique(prev.events, event),
        }))
      } catch (err) {
        console.error('Failed to add buy-in:', err)
        void fetchData()
      }
    })
  }

  // Remove one specific buy-in by id (manage sheet). Drops the player from the
  // table if it was their last one — mirrors the default − behaviour.
  const handleRemoveBuyIn = (playerId: string, buyInId: string) => {
    setBuyInError('')

    const remainingForPlayer = optimisticState.buyIns.filter(
      (b) => b.player_id === playerId && b.id !== buyInId,
    )
    const willDropPlayer = remainingForPlayer.length === 0
    const removed = optimisticState.buyIns.find((b) => b.id === buyInId)
    if (!removed) return

    const nowIso = new Date().toISOString()
    const optimisticRemoveEvent: GameEvent = {
      id: crypto.randomUUID(),
      game_id: gameId,
      event_type: 'buy_in_removed',
      player_id: playerId,
      amount: removed.amount,
      description: null,
      created_by: '',
      created_at: nowIso,
    }
    const optimisticPlayerRemovedEvent: GameEvent | undefined = willDropPlayer
      ? {
          id: crypto.randomUUID(),
          game_id: gameId,
          event_type: 'buy_in_removed',
          player_id: playerId,
          amount: null,
          description: 'הוסר מהשולחן',
          created_by: '',
          created_at: nowIso,
        }
      : undefined

    if (willDropPlayer) setManagePlayerId(null)

    startTransition(async () => {
      applyOptimistic({
        type: 'remove_buy_in',
        buyInId,
        removeEvent: optimisticRemoveEvent,
        alsoRemovePlayerId: willDropPlayer ? playerId : undefined,
        playerRemovedEvent: optimisticPlayerRemovedEvent,
      })
      try {
        const result = await sendAgainIfLost(() => removeBuyInAction(gameId, buyInId))
        if (!result) {
          void fetchData()
          return
        }
        confirm((prev) => {
          const eventsAfterRemove = prependUnique(prev.events, result.removeEvent)
          const events = result.playerRemoved
            ? prependUnique(eventsAfterRemove, result.playerRemoved.event)
            : eventsAfterRemove
          return {
            ...prev,
            buyIns: prev.buyIns.filter((b) => b.id !== result.removedBuyIn.id),
            events,
            players: result.playerRemoved
              ? prev.players.filter((p) => p.id !== playerId)
              : prev.players,
          }
        })
      } catch (err) {
        const msg = getBuyInErrorMessage(err, t)
        if (msg) setBuyInError(msg)
        else console.error('Failed to remove buy-in:', err)
        void fetchData()
      }
    })
  }

  // Record / update how much a player left with, mid-game.
  // Persist where everyone sits. Optimistic so the seat lands under the
  // finger immediately; a failure refetches rather than leaving the table
  // showing an arrangement the server never accepted.
  const handleReorderSeats = (orderedPlayerIds: string[]) => {
    startTransition(async () => {
      applyOptimistic({ type: 'reorder_players', orderedIds: orderedPlayerIds })
      try {
        await sendAgainIfLost(() => setSeatOrderAction(gameId, orderedPlayerIds))
        confirm((prev) => ({
          ...prev,
          players: applyOrder(prev.players, orderedPlayerIds),
        }))
      } catch (err) {
        console.error('Failed to save seat order:', err)
        void fetchData()
      }
    })
  }

  const handleSetCashOut = (playerId: string, amount: number) => {
    setBuyInError('')
    if (!Number.isInteger(amount) || amount < 0) return

    const nowIso = new Date().toISOString()
    const existing = optimisticState.cashOuts.find(
      (c) => c.player_id === playerId,
    )
    const optimisticCashOut: CashOut = {
      id: existing?.id ?? crypto.randomUUID(),
      game_id: gameId,
      player_id: playerId,
      amount,
      created_by: existing?.created_by ?? '',
      created_at: existing?.created_at ?? nowIso,
      updated_at: nowIso,
    }

    startTransition(async () => {
      applyOptimistic({ type: 'set_cash_out', cashOut: optimisticCashOut })
      try {
        const cashOut = await sendAgainIfLost(() => setCashOutAction(gameId, playerId, amount))
        confirm((prev) => ({
          ...prev,
          cashOuts: [
            ...prev.cashOuts.filter((c) => c.player_id !== playerId),
            cashOut,
          ],
        }))
      } catch (err) {
        console.error('Failed to set cash-out:', err)
        void fetchData()
      }
    })
  }

  const handleClearCashOut = (playerId: string) => {
    setBuyInError('')
    startTransition(async () => {
      applyOptimistic({ type: 'clear_cash_out', playerId })
      try {
        await sendAgainIfLost(() => clearCashOutAction(gameId, playerId))
        confirm((prev) => ({
          ...prev,
          cashOuts: prev.cashOuts.filter((c) => c.player_id !== playerId),
        }))
      } catch (err) {
        console.error('Failed to clear cash-out:', err)
        void fetchData()
      }
    })
  }

  const handleSetManagers = (nextManagerPlayerIds: string[]) => {
    setShowSettings(false)
    const previous = serverState.managerPlayerIds
    startTransition(async () => {
      applyOptimistic({ type: 'set_managers', managerPlayerIds: nextManagerPlayerIds })
      try {
        await setGameManagersAction(gameId, nextManagerPlayerIds)
        confirm((prev) => ({
          ...prev,
          managerPlayerIds: nextManagerPlayerIds,
        }))
      } catch (err) {
        console.error('Failed to update managers:', err)
        // Roll back to the last known server value, then resync.
        confirm((prev) => ({ ...prev, managerPlayerIds: previous }))
        void fetchData()
      }
    })
  }

  const handleDeleteGame = async () => {
    if (deletingGame) return
    setDeletingGame(true)
    leaving.current = true
    try {
      await deleteGameAction(groupId, gameId)
      // replace (not push) so the now-deleted game page leaves the history —
      // otherwise Back lands on a 404. The action renders the home again, so
      // the deleted table is gone from its lists.
      router.replace('/groups')
    } catch (err) {
      console.error('Failed to delete game:', err)
      leaving.current = false
      throw err
    } finally {
      setDeletingGame(false)
    }
  }

  if (gone) {
    return (
      <>
        <PageHeader title={game.name} showBack onBack={() => router.replace('/groups')} />
        <main className="flex-1 flex flex-col items-center justify-center gap-5 px-6">
          <p className="text-xl font-bold">{t.game.gone}</p>
          <Button className="min-w-40" onClick={() => router.replace('/groups')}>
            {t.tour.toHome}
          </Button>
        </main>
      </>
    )
  }

  const symbol = t.currency[game.currency]
  const totalBuyIns = buyIns.reduce((s, b) => s + b.amount, 0)
  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0)

  return (
    <>
      <PageHeader
        title={game.name}
        showBack
        action={
          <HeaderIconButton
            label={t.game.gameSettings}
            onClick={() => setShowSettings(true)}
          >
            <GearIcon />
          </HeaderIconButton>
        }
      />

      <main className="flex-1 px-4 py-4 flex flex-col gap-4">
        {buyInError && (
          <p className="text-sm text-negative text-center px-2">{buyInError}</p>
        )}

        {!canManage && (
          <p className="text-xs text-text-muted text-center bg-surface-elevated rounded-lg py-2 px-3">
            {t.game.readOnlyNotice}
          </p>
        )}

        <PokerTable
          seats={tableSeats}
          defaultBuyIn={game.default_buy_in}
          currency={game.currency}
          pot={totalBuyIns}
          readOnly={!canManage}
          onAddDefault={handleAddDefaultBuyIn}
          onRemoveDefault={handleRemoveDefaultBuyIn}
          onSetCount={handleSetBuyInCount}
          onSeatClick={setManagePlayerId}
          onReorder={handleReorderSeats}
        />

        {expenseError && (
          <p className="text-sm text-negative text-center px-2">
            {expenseError}
          </p>
        )}

        {/* The running total doubles as the way into the expense list, so
            correcting a mistyped amount needs no new button on the table. */}
        {totalExpenses > 0 && (
          <button
            type="button"
            onClick={() => setShowExpenseList(true)}
            className="flex items-center justify-center gap-1.5 mx-auto text-sm
              text-text-muted min-h-[44px] px-3 rounded-lg
              active:bg-surface-elevated/60 transition-colors"
          >
            <span>
              {t.game.expensesTotal}:{' '}
              <span className="font-semibold text-text-secondary" dir="ltr">
                {symbol}{totalExpenses}
              </span>
            </span>
            <ChevronForward
              className={dir === 'ltr' ? 'scale-x-[-1]' : undefined}
            />
          </button>
        )}

        {canManage && (
          <button
            type="button"
            onClick={() => setShowAddPlayer(true)}
            className={`flex items-center justify-center gap-2 py-2.5 rounded-xl border border-dashed text-sm active:bg-surface-elevated transition-colors min-h-[44px] ${
              tableSeats.length === 0
                ? 'border-accent text-accent bg-accent/10 font-medium'
                : 'border-border text-text-muted'
            }`}
          >
            <span className="text-lg leading-none">+</span>
            {t.players.addToGame}
          </button>
        )}

        <GameActivityLog
          events={events}
          playerNames={playerNames}
          currency={game.currency}
        />

        {canManage && (
          <div className="flex flex-col gap-3 mt-auto pt-4">
            <Button
              variant="secondary"
              fullWidth
              size="lg"
              onClick={() => setShowExpense(true)}
            >
              {t.expenses.title}
            </Button>
            <Button
              fullWidth
              size="lg"
              disabled={mutating || closing}
              onClick={() =>
                startClosing(() => router.push(`/groups/${groupId}/games/${gameId}/close`))
              }
            >
              {mutating || closing ? t.common.loading : t.game.closeGame}
            </Button>
            <Button
              variant="danger"
              fullWidth
              size="lg"
              onClick={() => setShowDeleteGame(true)}
            >
              {t.game.deleteGame}
            </Button>
          </div>
        )}
      </main>

      <ConfirmSheet
        open={showDeleteGame}
        onClose={() => setShowDeleteGame(false)}
        title={t.game.deleteGameTitle}
        message={t.game.deleteGameWarning}
        confirmLabel={t.game.deleteGameConfirm}
        cancelLabel={t.common.cancel}
        onConfirm={handleDeleteGame}
      />

      <ExpenseListSheet
        open={showExpenseList}
        onClose={() => setShowExpenseList(false)}
        expenses={expenses}
        participants={expenseParticipants}
        players={players}
        currency={game.currency}
        onSelect={
          canManage
            ? (expenseId) => {
                setShowExpenseList(false)
                setExpenseError('')
                setEditingExpenseId(expenseId)
              }
            : undefined
        }
      />

      <ExpenseSheet
        open={showExpense || editingExpense !== null}
        onClose={() => {
          setShowExpense(false)
          setEditingExpenseId(null)
        }}
        players={visiblePlayers}
        rosterPlayers={players}
        currency={game.currency}
        editing={editingExpense}
        onSubmit={handleAddExpense}
        onUpdate={handleUpdateExpense}
        onDelete={handleDeleteExpense}
      />

      <AddPlayerToGameSheet
        open={showAddPlayer}
        onClose={() => setShowAddPlayer(false)}
        gameId={gameId}
        gameName={game.name}
        defaultBuyIn={game.default_buy_in}
        currency={game.currency}
        playersNotInGame={playersNotInGame}
        playersAtZeroBuyIn={playersAtZeroBuyIn}
        existingNames={players.map((p) => p.display_name)}
        addingPlayerId={null}
        savingNew={false}
        onAddExisting={async (playerIds) => {
          handleAddExistingPlayers(playerIds)
        }}
        onAddBuyInToPlayer={async (playerId) => {
          handleAddBuyInToPlayer(playerId)
        }}
        onAddNew={async (name, addToGroup, withBuyIn) => {
          handleAddNewPlayer(name, addToGroup, withBuyIn)
        }}
      />

      <PlayerManageSheet
        open={managePlayer != null}
        onClose={() => setManagePlayerId(null)}
        player={managePlayer}
        buyIns={managePlayerBuyIns}
        cashOut={managePlayerCashOut}
        defaultBuyIn={game.default_buy_in}
        currency={game.currency}
        onAddBuyIn={(amount) =>
          managePlayer && handleAddCustomBuyIn(managePlayer.id, amount)
        }
        onRemoveBuyIn={(buyInId) =>
          managePlayer && handleRemoveBuyIn(managePlayer.id, buyInId)
        }
        onSetCashOut={(amount) =>
          managePlayer && handleSetCashOut(managePlayer.id, amount)
        }
        onClearCashOut={() =>
          managePlayer && handleClearCashOut(managePlayer.id)
        }
      />

      <GameSettingsSheet
        open={showSettings}
        onClose={() => setShowSettings(false)}
        players={visiblePlayers}
        managerPlayerIds={managerPlayerIds}
        gameName={game.name}
        onSave={handleSetManagers}
        onRename={handleRenameGame}
      />
    </>
  )
}
