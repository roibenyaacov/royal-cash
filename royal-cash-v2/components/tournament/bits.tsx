'use client'

import type { ReactNode } from 'react'
import { bannerFor, formatClock, type ClockPosition } from '@/lib/tournament/clock'
import type { TournamentLevel, TournamentState } from '@/lib/tournament/types'
import { fill } from '@/lib/i18n/fill'
import type { TranslationDict } from '@/lib/i18n/types'
import type { Currency } from '@/lib/domain/types'
import { money } from '@/components/home/home-bits'

/** Keeps numbers and signs in order inside a Hebrew sentence. */
export const ltr = (s: string | number) => `\u2066${s}\u2069`

export const thousands = (n: number) => n.toLocaleString('en-US')

export const blindsOf = (l: Pick<TournamentLevel, 'small_blind' | 'big_blind'>) =>
  ltr(`${thousands(l.small_blind ?? 0)} / ${thousands(l.big_blind ?? 0)}`)

export const cash = (n: number, t: TranslationDict, currency: Currency) =>
  ltr(money(n, t.currency[currency] ?? '₪'))

/** The status line above the clock, in words. `back` is said on a break. */
export function bannerText(
  t: TranslationDict,
  state: Pick<TournamentState, 'state' | 'levels' | 'rebuy_close_ms' | 'paused_at'>,
  position: ClockPosition,
  now: number | null,
  back: string,
): { icon: IconName; text: string; tone: 'warning' | 'accent' } | null {
  const banner = bannerFor(state, position)
  switch (banner?.kind) {
    case 'paused': {
      const since = state.paused_at && now ? now - Date.parse(state.paused_at) : 0
      return { icon: 'pause', text: fill(t.tour.pausedFor, { time: ltr(formatClock(since, true)) }), tone: 'warning' }
    }
    case 'break':
      return { icon: 'cup', text: back, tone: 'accent' }
    case 'nextHand':
      return { icon: 'cards', text: fill(t.tour.nextHand, { blinds: blindsOf(banner.level) }), tone: 'accent' }
    case 'rebuyClosing':
      return { icon: 'clock', text: t.tour.rebuyClosing, tone: 'warning' }
    case 'breakSoon':
      return { icon: 'cup', text: t.tour.breakSoon, tone: 'warning' }
    case 'levelSoon':
      return { icon: 'clock', text: fill(t.tour.levelSoon, { blinds: blindsOf(banner.level) }), tone: 'warning' }
    default:
      return null
  }
}

export const toneClass = {
  warning: 'bg-warning/10 border-warning/35 text-warning',
  accent: 'bg-accent/12 border-accent/40 text-accent',
}

/** The words for an error code from the database, or for a lost connection. */
export function errorText(t: TranslationDict, code: string): string {
  return (t.tour.errors as Record<string, string>)[code] ?? t.tour.errors.other
}

export function SectionHead({ title, count }: { title: string; count?: number }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <h2 className="text-base font-semibold text-text-primary">{title}</h2>
      {count != null && <span className="text-lg font-bold tabular-nums text-accent">{count}</span>}
    </div>
  )
}

export const cardClass = 'rounded-xl bg-surface border border-border overflow-hidden divide-y divide-border'

/** The gold-edged card the recommendation and the lobby share. */
export function GoldCard({ children }: { children: ReactNode }) {
  return (
    <div
      className="rounded-[20px] border border-accent/55 px-4 pt-4 pb-4 flex flex-col"
      style={{
        background:
          'radial-gradient(120% 90% at 100% 0%, rgba(201,168,76,0.18) 0%, rgba(26,26,26,1) 55%)',
      }}
    >
      {children}
    </div>
  )
}

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center">
      <span className="text-sm text-text-secondary">{label}</span>
      <span className="text-lg font-bold leading-[26px] tabular-nums whitespace-nowrap">{children}</span>
    </div>
  )
}

/** A row with − value +. */
export function StepperRow({
  label,
  value,
  onStep,
  canLess = true,
  canMore = true,
  less,
  more,
}: {
  label: string
  value: string
  onStep: (direction: 1 | -1) => void
  canLess?: boolean
  canMore?: boolean
  less: string
  more: string
}) {
  const base =
    'w-11 h-11 rounded-[10px] text-[22px] font-medium leading-none active:scale-95 transition-transform disabled:opacity-35 disabled:active:scale-100 border'
  return (
    <div className="flex items-center justify-between min-h-16 ps-4 pe-2.5 text-base">
      <span>{label}</span>
      <div dir="ltr" className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`${label}: ${less}`}
          disabled={!canLess}
          onClick={() => onStep(-1)}
          className={`${base} bg-surface-elevated border-border`}
        >
          −
        </button>
        <span dir="auto" aria-live="polite" className="w-20 text-center text-lg font-bold tabular-nums whitespace-nowrap">
          {value}
        </span>
        <button
          type="button"
          aria-label={`${label}: ${more}`}
          disabled={!canMore}
          onClick={() => onStep(1)}
          className={`${base} bg-accent/12 border-accent/30 text-accent`}
        >
          +
        </button>
      </div>
    </div>
  )
}

/** The bar with the main action, resting on the bottom navigation. */
export function ActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-[calc(57px+var(--safe-bottom))] z-20 flex flex-col gap-2 px-4 py-3 bg-bg border-t border-border">
      {children}
    </div>
  )
}

/** Two or three choices side by side, one of them on. */
export function Segments<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: [T, string][]
  onChange: (value: T) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-[10px] bg-bg p-[3px]">
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          onClick={() => onChange(key)}
          className={`flex-1 h-11 rounded-lg text-base transition-colors ${
            value === key ? 'bg-accent font-semibold text-black' : 'text-text-secondary'
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

export function DashedButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full min-h-11 rounded-xl border border-dashed border-[#4a4a4a] text-[15px] text-text-secondary flex items-center justify-center gap-2 active:bg-surface"
    >
      <Icon name="plus" className="w-4 h-4" />
      {children}
    </button>
  )
}

const ICONS = {
  plus: <path d="M12 5v14M5 12h14" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5 10 17.5 19 7" />,
  pencil: <path d="M4 20h4L19 9l-4-4L4 16z" />,
  dots: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />,
  pause: <path d="M8 5v14M16 5v14" strokeWidth="3" />,
  play: <path d="M7 5l12 7-12 7z" fill="currentColor" />,
  skip: (
    <>
      <path d="M5 5l10 7-10 7z" fill="currentColor" />
      <path d="M19 5v14" strokeWidth="3" />
    </>
  ),
  tv: (
    <>
      <rect x="3" y="5" width="18" height="12" rx="2" />
      <path d="M8 21h8" />
    </>
  ),
  expand: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  sound: (
    <>
      <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
      <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />
    </>
  ),
  muted: (
    <>
      <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
      <path d="M16 9.5l5 5M21 9.5l-5 5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  cup: (
    <>
      <path d="M5 10h11v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z" />
      <path d="M16 11h1.5a2.5 2.5 0 0 1 0 5H16M8.5 4v2.5M12.5 4v2.5" />
    </>
  ),
  cards: (
    <>
      <rect x="3" y="5" width="11" height="15" rx="2" transform="rotate(-12 8.5 12.5)" />
      <rect x="10" y="4" width="11" height="15" rx="2" />
    </>
  ),
  calendar: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M4 10h16M8 3v4M16 3v4" />
    </>
  ),
  share: <path d="M12 15V4M8 7.5 12 3.5l4 4M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />,
} as const

export type IconName = keyof typeof ICONS

export function Icon({ name, className = 'w-5 h-5' }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      aria-hidden
    >
      {ICONS[name]}
    </svg>
  )
}
