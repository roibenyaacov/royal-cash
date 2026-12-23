'use client'

import { useMemo, useState } from 'react'
import { Card } from '@/components/ui/card'
import { ChevronForward } from '@/components/ui/chevron'
import { useLocale } from '@/lib/i18n/locale-context'
import type { TranslationDict } from '@/lib/i18n/types'
import type { GameEvent, GameEventType, Currency } from '@/lib/domain/types'

type GameActivityLogProps = {
  events: GameEvent[]
  playerNames: Map<string, string>
  currency: Currency
}

type GroupedEvent = {
  id: string
  player_id: string | null
  event_type: GameEventType
  unitAmount: number
  totalAmount: number
  count: number
  description: string | null
  created_at: string
}

export function GameActivityLog({
  events,
  playerNames,
  currency,
}: GameActivityLogProps) {
  const { t, dir } = useLocale()
  const [expanded, setExpanded] = useState(false)
  const [seenWatermark, setSeenWatermark] = useState<number | null>(null)
  const symbol = t.currency[currency]
  const grouped = useMemo(() => groupConsecutiveEvents(events), [events])

  const newestEventAt = useMemo(() => {
    if (events.length === 0) return null
    return Math.max(...events.map((e) => new Date(e.created_at).getTime()))
  }, [events])

  // Opening the log shows every entry, so on close we bank the newest
  // timestamp that was on screen. Doing this in the handler (rather than an
  // effect that mirrors `expanded`) keeps it a single render pass.
  const handleToggle = () => {
    if (expanded && newestEventAt !== null) {
      setSeenWatermark((prev) =>
        prev === null ? newestEventAt : Math.max(prev, newestEventAt),
      )
    }
    setExpanded((open) => !open)
  }

  const unseenCount = useMemo(() => {
    if (seenWatermark === null) return grouped.length
    return grouped.filter(
      (entry) => new Date(entry.created_at).getTime() > seenWatermark,
    ).length
  }, [grouped, seenWatermark])

  return (
    <section>
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={expanded}
        aria-label={expanded ? t.game.activityLogCollapse : t.game.activityLogExpand}
        className="flex items-center justify-between w-full gap-2 mb-3 min-h-[44px] -mx-1 px-1 rounded-lg active:bg-surface-elevated/60 transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-base font-semibold text-text-primary">
            {t.game.activityLog}
          </h2>
          {!expanded && unseenCount > 0 && (
            <span className="text-xs font-medium text-accent bg-accent/15 border border-accent/30 px-2 py-0.5 rounded-full shrink-0">
              {unseenCount}
            </span>
          )}
        </div>
        <ChevronForward
          className={`shrink-0 opacity-50 transition-transform duration-200 ${
            expanded ? '-rotate-90' : 'rotate-90'
          } ${dir === 'ltr' ? 'scale-x-[-1]' : ''}`}
        />
      </button>

      {expanded && (
        grouped.length === 0 ? (
          <p className="text-sm text-text-muted">{t.game.noActivity}</p>
        ) : (
          <div className="flex flex-col gap-2 max-h-[240px] overflow-y-auto">
            {grouped.map((entry) => (
              <Card key={entry.id} className="py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm text-text-primary">
                      {formatGroupedText(entry, playerNames, symbol, t)}
                    </p>
                    {entry.count === 1 &&
                      entry.description &&
                      !entry.event_type.startsWith('expense_') && (
                        <p className="text-xs text-text-muted mt-0.5">
                          {eventNote(entry.description, t)}
                        </p>
                      )}
                  </div>
                  <time
                    className="text-xs text-text-muted shrink-0"
                    dateTime={entry.created_at}
                  >
                    {formatTime(entry.created_at)}
                  </time>
                </div>
              </Card>
            ))}
          </div>
        )
      )}
    </section>
  )
}

function groupConsecutiveEvents(events: GameEvent[]): GroupedEvent[] {
  const sorted = [...events].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  )

  const groups: GroupedEvent[] = []

  for (const event of sorted) {
    const last = groups[groups.length - 1]

    if (last && canGroup(last, event)) {
      last.count += 1
      last.totalAmount += event.amount ?? 0
      last.created_at = event.created_at
      last.id = event.id
    } else {
      groups.push({
        id: event.id,
        player_id: event.player_id,
        event_type: event.event_type,
        unitAmount: event.amount ?? 0,
        totalAmount: event.amount ?? 0,
        count: 1,
        description: event.description,
        created_at: event.created_at,
      })
    }
  }

  return groups.reverse()
}

function canGroup(last: GroupedEvent, event: GameEvent): boolean {
  // Expenses are one-offs carrying their own description; collapsing two
  // of them into an "x2" row would hide which is which.
  if (event.event_type.startsWith('expense_')) return false
  if (event.event_type !== last.event_type) return false
  if (event.player_id !== last.player_id) return false
  if ((event.amount ?? 0) !== last.unitAmount) return false
  return true
}

function formatGroupedText(
  entry: GroupedEvent,
  playerNames: Map<string, string>,
  symbol: string,
  t: TranslationDict,
): string {
  const playerName = entry.player_id
    ? playerNames.get(entry.player_id) ?? t.game.unknownPlayer
    : ''

  const amount = entry.count > 1 ? entry.totalAmount : entry.unitAmount

  switch (entry.event_type) {
    case 'buy_in_added':
      return `${playerName} - ${t.game.eventBuyInAdded} ${symbol}${amount}`
    case 'buy_in_removed':
      return `${playerName} - ${t.game.eventBuyInRemoved} ${symbol}${amount}`
    case 'expense_added':
      return `${playerName} - ${t.expenses.title} ${symbol}${amount}${entry.description ? `: ${entry.description}` : ''}`
    case 'expense_updated':
      return `${playerName} - ${t.game.eventExpenseUpdated} ${symbol}${amount}${entry.description ? `: ${entry.description}` : ''}`
    case 'expense_removed':
      return `${playerName} - ${t.game.eventExpenseRemoved} ${symbol}${amount}${entry.description ? `: ${entry.description}` : ''}`
    default:
      return ''
  }
}

/** What the app itself wrote beside an event is stored in Hebrew. */
function eventNote(description: string, t: TranslationDict): string {
  switch (description) {
    case 'כניסה ראשונית':
      return t.game.noteFirstBuyIn
    case 'הצטרפות למשחק':
      return t.game.noteJoined
    case 'הוסר מהשולחן':
      return t.game.noteRemoved
    default:
      return description
  }
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  })
}
