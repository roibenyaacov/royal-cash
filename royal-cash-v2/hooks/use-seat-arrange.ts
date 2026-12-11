'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { impact } from '@/lib/native/feedback'

// ---------------------------------------------------------------------------
// Rearranging the seats, iOS-home-screen style.
//
// Built on pointer events rather than HTML5 drag-and-drop, which does not fire
// for touch on iOS Safari — and this table is used on a phone.
//
// Two ways in: the arrange button, or a long press on any seat. A long press
// both enters arrange mode and picks the seat up, so holding and moving is one
// gesture. In arrange mode a seat is picked up as soon as it is touched.
//
// While a seat is held it floats under the finger, and the other seats slide
// out of the way live — the order on screen is always the order you would get
// by letting go. That is what makes it feel like moving an app icon rather
// than aiming at a target.
//
// The drop slot is resolved against the slot positions measured when the
// drag started, not the seats' current positions. The seats are moving while
// you drag; measuring them would make the target flicker back and forth.
// ---------------------------------------------------------------------------

const LONG_PRESS_MS = 320
/** Finger slop before a press is treated as a scroll instead of a hold. */
const MOVE_CANCEL_PX = 10

type Point = { x: number; y: number }

export type SeatArrangeState = {
  arranging: boolean
  draggingId: string | null
  /** Where the held seat would land on release, in the original order. */
  dropIndex: number | null
  /** Finger position, viewport px. */
  dragPoint: Point
  /** Finger offset inside the held seat, so it does not jump to the finger. */
  grabOffset: Point
  /** Size of the held seat when picked up. */
  dragSize: { width: number; height: number }
}

type Options = {
  /** Seat ids in their current visual order. */
  orderedIds: string[]
  /** Commit a new order. Called once per drop, only when it changed. */
  onReorder: (nextIds: string[]) => void
  /** Arranging is meaningless on a read-only table. */
  disabled?: boolean
}

/** Move `id` to `index`, shifting the rest — the home-screen behaviour. */
export function moveSeat(ids: string[], id: string, index: number): string[] {
  const from = ids.indexOf(id)
  if (from === -1 || index < 0 || index >= ids.length || from === index) {
    return ids
  }
  const next = [...ids]
  next.splice(from, 1)
  next.splice(index, 0, id)
  return next
}

export function useSeatArrange({ orderedIds, onReorder, disabled }: Options) {
  const [arranging, setArranging] = useState(false)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)
  const [dragPoint, setDragPoint] = useState<Point>({ x: 0, y: 0 })
  const [grabOffset, setGrabOffset] = useState<Point>({ x: 0, y: 0 })
  const [dragSize, setDragSize] = useState({ width: 0, height: 0 })

  // Element per seat, used to measure the slots when a drag begins.
  const seatRefs = useRef(new Map<string, HTMLElement | null>())
  /** Slot centres by index, frozen for the duration of one drag. */
  const slotCentres = useRef<Point[]>([])
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pressOrigin = useRef<Point | null>(null)
  const pressedId = useRef<string | null>(null)
  // Mirrors state so the window listeners, which are bound once, read fresh
  // values without being torn down and rebound on every move.
  const draggingIdRef = useRef<string | null>(null)
  const dropIndexRef = useRef<number | null>(null)
  const orderedIdsRef = useRef(orderedIds)

  useEffect(() => {
    orderedIdsRef.current = orderedIds
  }, [orderedIds])

  const registerSeat = useCallback((id: string, el: HTMLElement | null) => {
    if (el) seatRefs.current.set(id, el)
    else seatRefs.current.delete(id)
  }, [])

  const clearLongPress = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
    pressOrigin.current = null
    pressedId.current = null
  }, [])

  const endDrag = useCallback(() => {
    const heldId = draggingIdRef.current
    const target = dropIndexRef.current

    if (heldId && target !== null) {
      const current = orderedIdsRef.current
      const next = moveSeat(current, heldId, target)
      if (next !== current) onReorder(next)
    }

    draggingIdRef.current = null
    dropIndexRef.current = null
    slotCentres.current = []
    setDraggingId(null)
    setDropIndex(null)
  }, [onReorder])

  const beginDrag = useCallback((id: string, origin: Point) => {
    // Freeze where each slot is, in the current order.
    slotCentres.current = orderedIdsRef.current.map((seatId) => {
      const el = seatRefs.current.get(seatId)
      if (!el) return { x: Number.NaN, y: Number.NaN }
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })

    const el = seatRefs.current.get(id)
    const rect = el?.getBoundingClientRect()
    setGrabOffset(
      rect ? { x: origin.x - rect.left, y: origin.y - rect.top } : { x: 0, y: 0 },
    )
    setDragSize(rect ? { width: rect.width, height: rect.height } : { width: 0, height: 0 })

    draggingIdRef.current = id
    const index = orderedIdsRef.current.indexOf(id)
    dropIndexRef.current = index === -1 ? null : index
    setDraggingId(id)
    setDropIndex(index === -1 ? null : index)
    setDragPoint(origin)
    void impact('medium')
  }, [])

  // Nearest frozen slot centre wins, so the target still resolves in the gaps
  // between seats around the oval.
  const resolveDropIndex = useCallback((point: Point): number | null => {
    let bestIndex: number | null = null
    let bestDistance = Infinity
    slotCentres.current.forEach((centre, index) => {
      if (Number.isNaN(centre.x)) return
      const distance = Math.hypot(point.x - centre.x, point.y - centre.y)
      if (distance < bestDistance) {
        bestDistance = distance
        bestIndex = index
      }
    })
    return bestIndex
  }, [])

  // One set of window-level listeners for the whole drag, so the gesture
  // survives the finger leaving the seat it started on.
  useEffect(() => {
    if (disabled) return

    function handleMove(e: PointerEvent) {
      const point = { x: e.clientX, y: e.clientY }

      // Still deciding whether this is a hold or a scroll.
      if (pressOrigin.current && !draggingIdRef.current) {
        const moved = Math.hypot(
          point.x - pressOrigin.current.x,
          point.y - pressOrigin.current.y,
        )
        if (moved > MOVE_CANCEL_PX) clearLongPress()
        return
      }

      if (!draggingIdRef.current) return
      e.preventDefault()
      setDragPoint(point)

      const next = resolveDropIndex(point)
      if (next !== null && next !== dropIndexRef.current) {
        dropIndexRef.current = next
        setDropIndex(next)
        void impact('light')
      }
    }

    // iOS starts a native scroll from touchmove regardless of pointer events;
    // only cancelling the touch itself keeps the page still under the seat.
    function handleTouchMove(e: TouchEvent) {
      if (draggingIdRef.current && e.cancelable) e.preventDefault()
    }

    function handleUp() {
      clearLongPress()
      if (draggingIdRef.current) endDrag()
    }

    window.addEventListener('pointermove', handleMove, { passive: false })
    window.addEventListener('touchmove', handleTouchMove, { passive: false })
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleUp)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('touchmove', handleTouchMove)
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('pointercancel', handleUp)
    }
  }, [disabled, clearLongPress, endDrag, resolveDropIndex])

  useEffect(() => {
    return () => {
      if (longPressTimer.current) clearTimeout(longPressTimer.current)
    }
  }, [])

  const onSeatPointerDown = useCallback(
    (id: string, e: React.PointerEvent) => {
      if (disabled) return
      // Leave the steppers and the count field alone.
      const target = e.target as HTMLElement | null
      if (target?.closest('[data-no-drag]')) return
      const origin = { x: e.clientX, y: e.clientY }

      // Already arranging: pick it up straight away.
      if (arranging) {
        beginDrag(id, origin)
        return
      }

      pressOrigin.current = origin
      pressedId.current = id
      longPressTimer.current = setTimeout(() => {
        longPressTimer.current = null
        if (pressedId.current !== id) return
        setArranging(true)
        beginDrag(id, origin)
      }, LONG_PRESS_MS)
    },
    [arranging, disabled, beginDrag],
  )

  const cancelPress = useCallback(() => {
    if (!draggingIdRef.current) clearLongPress()
  }, [clearLongPress])

  const toggleArranging = useCallback(() => {
    setArranging((on) => {
      if (on) endDrag()
      return !on
    })
  }, [endDrag])

  const stopArranging = useCallback(() => {
    endDrag()
    setArranging(false)
  }, [endDrag])

  // True while a seat is held, so the seat's click handler can bow out
  // instead of opening the manage sheet on release.
  const suppressNextClick = draggingId !== null

  return {
    state: {
      arranging,
      draggingId,
      dropIndex,
      dragPoint,
      grabOffset,
      dragSize,
    } as SeatArrangeState,
    registerSeat,
    onSeatPointerDown,
    cancelPress,
    toggleArranging,
    stopArranging,
    suppressNextClick,
  }
}
