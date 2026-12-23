'use client'

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

export const GOLD = 'linear-gradient(135deg, #c9a84c 0%, #e8c96a 50%, #c9a84c 100%)'

/** Staggered entrance: each block rises in a beat after the one above it. */
export function Reveal({
  index,
  children,
  className = '',
  style,
}: {
  index: number
  children: ReactNode
  className?: string
  style?: CSSProperties
}) {
  return (
    <div
      className={`home-reveal ${className}`}
      style={{ animationDelay: `${60 + index * 70}ms`, ...style }}
    >
      {children}
    </div>
  )
}

export function SectionTitle({ title, action }: { title: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between px-1 mb-2.5">
      <h2 className="text-sm font-semibold text-text-secondary">{title}</h2>
      {action}
    </div>
  )
}

/** Counts up to `value` once on mount (from `initial`), then follows it without replaying. */
export function useCountUp(value: number, duration = 1100, initial = 0) {
  const [shown, setShown] = useState(initial)
  const from = useRef(initial)
  useEffect(() => {
    const length = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : duration
    const start = from.current
    const t0 = performance.now()
    let raf = 0
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / length)
      const eased = 1 - Math.pow(1 - p, 3)
      setShown(Math.round(start + (value - start) * eased))
      if (p < 1) raf = requestAnimationFrame(step)
      else from.current = value
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value, duration])
  return shown
}

export function money(amount: number, symbol: string, signed = false): string {
  const abs = `${symbol}${Math.abs(amount).toLocaleString('en-US')}`
  if (amount < 0) return `−${abs}`
  return signed && amount > 0 ? `+${abs}` : abs
}

/** Five little bars, one per night: tall green for a win, short red for a loss. */
export function FormBars({ form, small = false }: { form: number[]; small?: boolean }) {
  const tall = small ? 12 : 18
  const short = small ? 6 : 9
  return (
    <div className="w-fit flex items-end gap-[3px]" style={{ height: tall }} dir="ltr" aria-hidden>
      {form.map((net, i) => (
        <span
          key={i}
          className={`block rounded-[2px] ${net > 0 ? 'bg-positive' : 'bg-negative/75'}`}
          style={{ width: small ? 5 : 6, height: net > 0 ? tall : short }}
        />
      ))}
    </div>
  )
}

export function Chevron({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 8 13" fill="none" className={`w-[7px] h-[11px] ltr:scale-x-[-1] ${className}`} aria-hidden>
      <path d="M7 1L1 6.5L7 12" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Banknotes: a cash table. */
export function CashIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <rect x="2" y="5" width="16.5" height="10.5" rx="2" />
      <circle cx="10.25" cy="10.25" r="2.4" />
      <path d="M22 9v8a2 2 0 0 1-2 2H6.5" />
    </svg>
  )
}

/** A cup: a tournament. */
export function TrophyIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z" />
      <path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4" />
    </svg>
  )
}

export function PlusGlyph({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={className} aria-hidden>
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}
