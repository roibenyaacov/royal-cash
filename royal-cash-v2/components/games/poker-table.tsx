'use client'

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { useLocale } from '@/lib/i18n/locale-context'
import { resolveSeatNames } from '@/lib/display/seat-names'
import { PlayerAvatar } from '@/components/games/player-avatar'
import { impact } from '@/lib/native/feedback'
import { moveSeat, useSeatArrange } from '@/hooks/use-seat-arrange'
import { hashString as hashSeed } from '@/lib/display/avatar'
import type { BuyIn, CashOut, Currency } from '@/lib/domain/types'

// ---------------------------------------------------------------------------
// PokerTable — seats the players around a felt table instead of a flat list.
//
// Players are distributed around an oval felt: one seat caps the top, one caps
// the bottom, and the rest face each other down the left and right rails. The
// felt is a contained, normal-sized oval (not a full-bleed background) and
// grows taller as players are added, so 8+ players stay readable (the page
// scrolls) instead of cramming. The pot + active-player count sit in the
// middle of the felt.
// ---------------------------------------------------------------------------

export type TableSeatData = {
  id: string
  name: string
  buyIns: BuyIn[]
  cashOut: CashOut | null
  /** Uploaded photo, if this player has one. Null falls back to a sheep. */
  avatarUrl?: string | null
  /**
   * Seeds the fallback sheep. The linked account where there is one, so the
   * same person keeps the same sheep across groups and on their own
   * profile, rather than one per seat they happen to hold.
   */
  avatarSeed?: string
}

type PokerTableProps = {
  seats: TableSeatData[]
  defaultBuyIn: number
  currency: Currency
  pot: number
  readOnly?: boolean
  onAddDefault: (playerId: string) => void
  onRemoveDefault: (playerId: string) => void
  onSetCount: (playerId: string, count: number) => void
  onSeatClick: (playerId: string) => void
  /** Commit a new seating order. Omit to leave the table unarrangeable. */
  onReorder?: (orderedPlayerIds: string[]) => void
}

export function PokerTable({
  seats,
  defaultBuyIn,
  currency,
  pot,
  readOnly = false,
  onAddDefault,
  onRemoveDefault,
  onSetCount,
  onSeatClick,
  onReorder,
}: PokerTableProps) {
  const { t } = useLocale()
  const symbol = t.currency[currency]

  const seatIds = useMemo(() => seats.map((s) => s.id), [seats])
  const seatKey = seatIds.join('|')

  // The order just dropped, held until the seats prop catches up. Without it
  // the table snaps back to the old order for a frame between letting go and
  // the optimistic update landing, and the seats visibly bounce.
  const [pendingOrder, setPendingOrder] = useState<{
    order: string[]
    fromKey: string
  } | null>(null)
  const commitReorder = useCallback(
    (next: string[]) => {
      setPendingOrder({ order: next, fromKey: seatKey })
      onReorder?.(next)
    },
    [onReorder, seatKey],
  )
  const baseIds =
    pendingOrder && pendingOrder.fromKey === seatKey
      ? pendingOrder.order
      : seatIds
  const {
    state: arrange,
    registerSeat,
    onSeatPointerDown,
    cancelPress,
    toggleArranging,
    stopArranging,
    suppressNextClick,
  } = useSeatArrange({
    orderedIds: baseIds,
    onReorder: commitReorder,
    disabled: readOnly || !onReorder,
  })

  const canArrange = !readOnly && !!onReorder && seats.length > 1

  // Seats are ~96px wide, so a full "Roi Ben Yaacov" used to be truncated by
  // the amount next to it ("₪1050 · ...ti"). Show the first name instead,
  // widened only as far as it takes to keep two seats apart.
  const seatLabels = useMemo(() => resolveSeatNames(seats), [seats])

  // What is on screen: the base order with the held seat already moved to
  // where it would land. The other seats slide there live as the finger moves.
  const displaySeats = useMemo(() => {
    const byId = new Map(seats.map((s) => [s.id, s]))
    let ids = baseIds
    if (arrange.draggingId && arrange.dropIndex !== null) {
      ids = moveSeat(baseIds, arrange.draggingId, arrange.dropIndex)
    }
    return ids
      .map((id) => byId.get(id))
      .filter((s): s is TableSeatData => !!s)
  }, [seats, baseIds, arrange.draggingId, arrange.dropIndex])
  const displayKey = displaySeats.map((s) => s.id).join('|')

  // FLIP: when a seat changes place, start it at its old spot and let it
  // glide to the new one, instead of teleporting.
  const tableRef = useRef<HTMLDivElement>(null)
  const seatWrappers = useRef(new Map<string, HTMLElement>())
  const lastPositions = useRef(new Map<string, { x: number; y: number }>())
  const draggingIdForFlip = arrange.draggingId
  useLayoutEffect(() => {
    const table = tableRef.current
    if (!table) return
    const origin = table.getBoundingClientRect()
    const next = new Map<string, { x: number; y: number }>()
    seatWrappers.current.forEach((el, id) => {
      const r = el.getBoundingClientRect()
      const pos = { x: r.left - origin.left, y: r.top - origin.top }
      next.set(id, pos)
      const prev = lastPositions.current.get(id)
      if (!prev || id === draggingIdForFlip) return
      const dx = prev.x - pos.x
      const dy = prev.y - pos.y
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return
      el.style.transition = 'none'
      el.style.transform = `translate(${dx}px, ${dy}px)`
      void el.offsetWidth
      el.style.transition = 'transform 260ms cubic-bezier(0.2, 0.8, 0.2, 1)'
      el.style.transform = ''
    })
    lastPositions.current = next
  }, [displayKey, draggingIdForFlip])

  const draggedSeat = arrange.draggingId
    ? seats.find((s) => s.id === arrange.draggingId) ?? null
    : null

  // top + bottom caps, the rest alternate down the right and left rails so the
  // two columns stay balanced (right gets the extra seat on odd counts).
  const top = displaySeats[0] ?? null
  const bottom =
    displaySeats.length > 1 ? displaySeats[displaySeats.length - 1] : null
  const middle = displaySeats.slice(1, Math.max(1, displaySeats.length - 1))

  const right: TableSeatData[] = []
  const left: TableSeatData[] = []
  middle.forEach((seat, i) => (i % 2 === 0 ? right : left).push(seat))

  const rowCount = Math.max(left.length, right.length)
  const rows = Array.from({ length: rowCount }, (_, i) => ({
    left: left[i] ?? null,
    right: right[i] ?? null,
  }))

  const renderSeat = (seat: TableSeatData) => {
    const isDragging = arrange.draggingId === seat.id
    return (
      <div
        key={seat.id}
        ref={(el) => {
          registerSeat(seat.id, el)
          if (el) seatWrappers.current.set(seat.id, el)
          else seatWrappers.current.delete(seat.id)
        }}
        className="will-change-transform"
      >
        <TableSeat
          playerId={seat.id}
          avatarSeed={seat.avatarSeed ?? seat.id}
          avatarUrl={seat.avatarUrl ?? null}
          name={seatLabels.get(seat.id) ?? seat.name}
          fullName={seat.name}
          buyIns={seat.buyIns}
          cashOut={seat.cashOut}
          defaultBuyIn={defaultBuyIn}
          currency={currency}
          readOnly={readOnly}
          arranging={arrange.arranging}
          placeholder={isDragging}
          onPointerDown={(e) => canArrange && onSeatPointerDown(seat.id, e)}
          onPointerLeave={cancelPress}
          // A host at a real table is looking at the chips, not the screen.
          // The tap they feel is how they know the buy-in registered.
          onAddDefault={() => {
            void impact('medium')
            onAddDefault(seat.id)
          }}
          onRemoveDefault={() => {
            void impact('light')
            onRemoveDefault(seat.id)
          }}
          onSetCount={(count) => onSetCount(seat.id, count)}
          onClick={() => {
            // A long press that turned into a drag must not also open the
            // manage sheet when the finger comes up.
            if (suppressNextClick || arrange.arranging) return
            onSeatClick(seat.id)
          }}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col items-center">
      {canArrange && (
        <div className="mb-1 flex w-full max-w-[340px] justify-end px-1">
          <button
            type="button"
            onClick={arrange.arranging ? stopArranging : toggleArranging}
            aria-pressed={arrange.arranging}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors min-h-[36px] ${
              arrange.arranging
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-border bg-surface text-text-muted active:bg-surface-elevated'
            }`}
          >
            <ArrangeIcon />
            {arrange.arranging ? t.game.arrangeDone : t.game.arrangeSeats}
          </button>
        </div>
      )}

      {arrange.arranging && (
        <p className="mb-2 px-4 text-center text-[11px] text-text-muted">
          {t.game.arrangeHint}
        </p>
      )}

      <div
        ref={tableRef}
        className="relative mx-auto w-full max-w-[340px] min-h-[240px] py-3"
      >
      {/* Felt + gold rail — a contained oval table */}
      <div className="absolute inset-0 rounded-full p-1.5 bg-gradient-to-b from-[#caa85a] via-[#9a7c3a] to-[#6b5421] shadow-[0_8px_30px_rgba(0,0,0,0.5)]">
        <div className="h-full w-full rounded-full border border-black/40 bg-[radial-gradient(ellipse_at_50%_38%,#56565d_0%,#3a3a40_52%,#26262b_100%)] shadow-[inset_0_2px_22px_rgba(0,0,0,0.45)]" />
      </div>

      {/* Center pot — sits behind the seats, which hug the rails */}
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-4 text-center">
        <p className="text-[10px] uppercase tracking-wide text-accent/70">
          {t.game.totalPot}
        </p>
        <p className="text-xl font-bold text-accent tabular-nums" dir="ltr">
          {symbol}{pot}
        </p>
        <p className="mt-0.5 text-[11px] text-[#dcdce0]/80">
          {t.game.activePlayers}: {seats.length}
        </p>
        {seats.length === 0 && (
          <p className="mt-2 max-w-[200px] text-[11px] text-[#dcdce0]/60">
            {t.game.emptyTable}
          </p>
        )}
      </div>

      {/* Seats */}
      <div className="relative z-10 grid grid-cols-2 gap-x-1 gap-y-2 px-1">
        {top && <div className="col-span-2 flex justify-center">{renderSeat(top)}</div>}

        {rows.map((row, i) => (
          <div key={i} className="contents">
            <div className="flex justify-start">{row.left && renderSeat(row.left)}</div>
            <div className="flex justify-end">{row.right && renderSeat(row.right)}</div>
          </div>
        ))}

        {bottom && (
          <div className="col-span-2 flex justify-center">{renderSeat(bottom)}</div>
        )}
        </div>
      </div>

      {draggedSeat &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            aria-hidden
            className="pointer-events-none fixed z-[100]"
            style={{
              left: arrange.dragPoint.x - arrange.grabOffset.x,
              top: arrange.dragPoint.y - arrange.grabOffset.y,
              width: arrange.dragSize.width || undefined,
            }}
          >
            <div className="flex scale-110 flex-col items-center gap-1 drop-shadow-[0_10px_18px_rgba(0,0,0,0.55)]">
              <div className="rounded-full p-[1.5px] bg-gradient-to-b from-[#e0c476] to-[#9a7c3a] shadow-[0_0_10px_rgba(201,168,76,0.7)]">
                <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-black/40">
                  <PlayerAvatar
                    playerId={draggedSeat.avatarSeed ?? draggedSeat.id}
                    imageUrl={draggedSeat.avatarUrl ?? null}
                    name={draggedSeat.name}
                    size={36}
                  />
                </div>
              </div>
              <div className="rounded-2xl border border-accent/60 bg-surface px-2 py-1 text-[11px] font-semibold text-text-primary">
                {seatLabels.get(draggedSeat.id) ?? draggedSeat.name}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

function ArrangeIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3.5 w-3.5 shrink-0"
      aria-hidden
    >
      <path d="M8 2v12M2 8h12" />
      <path d="M8 2 6 4M8 2l2 2M8 14l-2-2M8 14l2-2" />
      <path d="M2 8l2-2M2 8l2 2M14 8l-2-2M14 8l-2 2" />
    </svg>
  )
}

// ---------------------------------------------------------------------------

type TableSeatProps = {
  playerId: string
  /** Seeds the seat's sheep. */
  avatarSeed: string
  /** Uploaded photo, shown instead of the sheep. */
  avatarUrl: string | null
  /** The table is in arrange mode — seats jiggle and steppers stand down. */
  arranging: boolean
  /** This seat is being held — it shows as a faint gap where it will land. */
  placeholder: boolean
  onPointerDown: (e: React.PointerEvent) => void
  onPointerLeave: () => void
  /** Short label shown on the seat — usually just the first name. */
  name: string
  /** Full name, kept for the accessible label and the native tooltip. */
  fullName: string
  buyIns: BuyIn[]
  cashOut: CashOut | null
  defaultBuyIn: number
  currency: Currency
  readOnly: boolean
  onAddDefault: () => void
  onRemoveDefault: () => void
  onSetCount: (count: number) => void
  onClick: () => void
}

function TableSeat(
  {
    playerId,
    avatarSeed,
    avatarUrl,
    name,
    fullName,
    buyIns,
    cashOut,
    defaultBuyIn,
    currency,
    readOnly,
    arranging,
    placeholder,
    onPointerDown,
    onPointerLeave,
    onAddDefault,
    onRemoveDefault,
    onSetCount,
    onClick,
  }: TableSeatProps,
) {
  const { t } = useLocale()
  const symbol = t.currency[currency]
  const totalBuyIn = buyIns.reduce((s, b) => s + b.amount, 0)
  const defaultCount = buyIns.filter((b) => b.amount === defaultBuyIn).length
  const isCashedOut = cashOut != null
  const net = isCashedOut ? cashOut.amount - totalBuyIn : 0

  const [countInput, setCountInput] = useState(String(defaultCount))
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (document.activeElement !== inputRef.current) {
      setCountInput(String(defaultCount))
    }
  }, [defaultCount])

  const commitCount = () => {
    const trimmed = countInput.trim()
    const parsed = trimmed === '' ? 0 : parseInt(trimmed, 10)
    if (!isNaN(parsed) && parsed >= 0) {
      setCountInput(String(parsed))
      if (parsed !== defaultCount) onSetCount(parsed)
    } else {
      setCountInput(String(defaultCount))
    }
  }

  const stepBtn =
    'flex items-center justify-center w-7 h-7 rounded-md text-base leading-none font-medium transition-transform active:scale-90'

  return (
    <div
      onPointerDown={onPointerDown}
      onPointerLeave={onPointerLeave}
      // No callout menu / text selection on long press (iOS).
      onContextMenu={(e) => e.preventDefault()}
      className={`flex w-[96px] max-w-full flex-col items-center gap-1 select-none [-webkit-touch-callout:none] transition-opacity ${
        arranging && !placeholder ? 'seat-jiggle touch-none' : ''
      } ${arranging ? 'touch-none' : ''} ${
        placeholder ? 'opacity-25 rounded-2xl outline-2 outline-dashed outline-accent/60' : ''
      }`}
      style={
        // Desynchronise the wobble so the seats do not shake in lockstep.
        {
          '--jiggle-delay': `${(hashSeed(playerId) % 7) * 0.04}s`,
        } as React.CSSProperties
      }
    >
      {/* Tap avatar + name to open the player manage sheet */}
      <button
        type="button"
        onClick={onClick}
        disabled={readOnly}
        title={fullName}
        aria-label={fullName}
        className="flex w-full flex-col items-center gap-1 rounded-2xl transition-opacity disabled:cursor-default enabled:active:opacity-70"
      >
        {/* Avatar with gold frame */}
        <div className="rounded-full p-[1.5px] bg-gradient-to-b from-[#e0c476] to-[#9a7c3a] shadow-[0_0_6px_rgba(201,168,76,0.4)]">
          <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-black/40">
            <PlayerAvatar
              playerId={avatarSeed}
              imageUrl={avatarUrl}
              name={fullName}
              size={36}
              muted={isCashedOut}
            />
          </div>
        </div>

        {/* Name over total — stacked (not side by side) so the name gets the
            full seat width and long names wrap instead of being clipped. */}
        <div className="flex w-full flex-col items-center gap-0.5 rounded-2xl border border-border bg-surface/90 px-1.5 py-1 backdrop-blur-sm">
          <span className="w-full break-words text-center text-[11px] font-semibold leading-tight text-text-primary">
            {name}
          </span>
          <span
            className="text-[11px] font-semibold leading-none tabular-nums text-accent"
            dir="ltr"
          >
            {symbol}{totalBuyIn}
          </span>
        </div>

        {/* Cashed-out badge */}
        {isCashedOut && (
          <div className="flex items-center gap-1 rounded-full bg-surface-elevated px-2 py-0.5 text-[10px]">
            <span className="text-text-muted">{t.game.cashedOut}</span>
            <span
              className={`font-semibold tabular-nums ${
                net >= 0 ? 'text-positive' : 'text-negative'
              }`}
              dir="ltr"
            >
              {net >= 0 ? '+' : '−'}{symbol}{Math.abs(net)}
            </span>
          </div>
        )}
      </button>

      {/* Stepper — hidden for non-managers (read-only view) */}
      {!readOnly && !arranging && (
        <div
          data-no-drag
          className="flex items-center gap-0.5 rounded-full border border-border bg-surface/90 p-0.5 backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={onRemoveDefault}
            disabled={defaultCount === 0}
            className={`${stepBtn} text-text-primary disabled:opacity-30`}
            aria-label={t.game.removeBuyIn}
          >
            −
          </button>
          <input
            ref={inputRef}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            value={countInput}
            onChange={(e) => setCountInput(e.target.value.replace(/\D/g, ''))}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={commitCount}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            className="h-7 w-7 rounded-md bg-surface-elevated text-center text-[13px] font-semibold tabular-nums text-text-primary border border-accent/40 border-dashed cursor-text focus:outline-none focus:border-solid focus:border-accent focus:ring-1 focus:ring-accent/40 focus:bg-accent/10"
            dir="ltr"
            title={t.game.editBuyInCount}
            aria-label={t.game.buyInCount}
          />
          <button
            type="button"
            onClick={onAddDefault}
            className={`${stepBtn} bg-accent/15 text-accent`}
            aria-label={t.game.addBuyIn}
          >
            +
          </button>
        </div>
      )}
    </div>
  )
}
