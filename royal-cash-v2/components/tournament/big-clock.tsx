'use client'

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { fill } from '@/lib/i18n/fill'
import {
  clockFace,
  estimateFinish,
  formatClock,
  formatHour,
  hourAt,
  positionAt,
} from '@/lib/tournament/clock'
import { startMs } from '@/lib/tournament/structure'
import type { TournamentState } from '@/lib/tournament/types'
import { bannerText, blindsOf, Icon, ltr, toneClass } from './bits'

/** What the big clock shows. A television gets exactly this and no more. */
export type ClockFace = Pick<
  TournamentState,
  | 'name'
  | 'state'
  | 'levels'
  | 'starting_stack'
  | 'entries'
  | 'players_left'
  | 'rebuy_close_ms'
  | 'paused_at'
  | 'scheduled_at'
> & { players: number; pot: string | null }

type Size = { width: number; height: number }

/**
 * The whole screen as a clock, for a phone on its side and for a television.
 * Everything is sized from one unit that follows the screen, so it fills a
 * phone and a 65 inch TV alike. `turned` lays it sideways on an upright phone.
 */
export function BigClock({
  face,
  elapsedMs,
  now,
  turned = false,
  onTap,
  tapLabel,
  corner,
}: {
  face: ClockFace
  elapsedMs: number
  now: number | null
  turned?: boolean
  onTap?: () => void
  tapLabel?: string
  corner?: ReactNode
}) {
  const { t } = useLocale()
  const size = useWindowSize()
  if (!size) return null
  const width = turned ? size.height : size.width
  const height = turned ? size.width : size.height
  const u = Math.min(width / 844, height / 390)
  const px = (n: number) => `${n * u}px`

  const position = positionAt(face.levels, elapsedMs)
  const lobby = face.state === 'lobby'
  const levelEnd = position ? startMs(face.levels, position.index + 1) : 0
  const backAt = position && now ? formatHour(hourAt(levelEnd, elapsedMs, now)) : ''
  const banner =
    position && !lobby
      ? bannerText(t, face, position, now, fill(t.tour.backAt, { time: ltr(backAt) }))
      : null
  const clock = !position
    ? ''
    : lobby
      ? formatClock(position.level.duration_sec * 1000)
      : clockFace(position)
  const scheduled = lobby && face.scheduled_at && now && Date.parse(face.scheduled_at) > now ? Date.parse(face.scheduled_at) : null
  const finish = now
    ? formatHour(estimateFinish(face, face.players, elapsedMs, scheduled ?? now))
    : ''

  const style: CSSProperties = turned
    ? { width, height, top: 0, left: size.width, transform: 'rotate(90deg)', transformOrigin: 'top left' }
    : { inset: 0 }

  const title = lobby
    ? face.name
    : position?.isBreak
      ? t.tour.breakTitle
      : position?.isLast
        ? t.tour.lastLevel
        : fill(t.tour.levelN, { n: ltr(position?.number ?? 1) })

  return (
    <div
      className="fixed z-[70] bg-bg text-text-primary flex flex-col justify-between overflow-hidden"
      style={{ ...style, padding: `${px(20)} max(5%, env(safe-area-inset-left, 0px))` }}
      onClick={onTap}
      role={onTap ? 'button' : undefined}
      aria-label={onTap ? tapLabel : undefined}
    >
      <div
        className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center font-bold"
        style={{ gap: px(16), minHeight: px(38), fontSize: px(26), lineHeight: px(32) }}
      >
        <span className="truncate">{title}</span>
        {banner || lobby ? (
          <span
            className={`flex items-center whitespace-nowrap rounded-full border font-semibold ${toneClass[banner?.tone ?? 'accent']}`}
            style={{ gap: px(8), padding: `${px(6)} ${px(16)}`, fontSize: px(18), lineHeight: px(24) }}
          >
            <span style={{ width: px(20), height: px(20) }}>
              <Icon name={banner?.icon ?? 'clock'} className="w-full h-full" />
            </span>
            {banner?.text ??
              (scheduled ? fill(t.tour.tv.startsAt, { time: ltr(formatHour(scheduled)) }) : t.tour.tv.almost)}
          </span>
        ) : (
          <span />
        )}
        <span className="justify-self-end whitespace-nowrap">
          {lobby ? (
            <span className="tabular-nums">{fillPlayers(face.players, t.home.players)}</span>
          ) : (
            <>
              {t.tour.left} <span className="tabular-nums">{ltr(`${face.players_left}/${face.players}`)}</span>
            </>
          )}
        </span>
      </div>

      <div className="flex flex-col items-center" style={{ gap: px(6) }}>
        <span
          dir="ltr"
          className={`font-bold tabular-nums ${face.state === 'paused' ? 'clock-blink' : ''}`}
          style={{ fontSize: px(clock.length > 5 ? 160 : 196), lineHeight: px(176), letterSpacing: '-0.03em' }}
        >
          {clock}
        </span>
        <span className="w-full rounded-full bg-border overflow-hidden" style={{ height: px(8) }}>
          <span
            className="block h-full rounded-full bg-accent"
            style={{ width: `${(lobby ? 1 : (position?.fraction ?? 0)) * 100}%` }}
          />
        </span>
      </div>

      <div className="flex items-end justify-between" style={{ gap: px(24) }}>
        {position?.isBreak ? (
          <>
            <Cell px={px} big label={t.tour.tv.returnTo}>{position.nextLevel ? blindsOf(position.nextLevel) : ''}</Cell>
            {position.nextNumber != null && <Cell px={px} label={t.tour.tv.nextLevel}>{position.nextNumber}</Cell>}
          </>
        ) : (
          <>
            <Cell px={px} big label={t.tour.blinds}>{position ? blindsOf(position.level) : ''}</Cell>
            {position?.nextLevel && <Cell px={px} label={t.tour.next}>{blindsOf(position.nextLevel)}</Cell>}
          </>
        )}
        {face.pot && <Cell px={px} label={t.tour.pot}>{face.pot}</Cell>}
        {!lobby && position?.breakInMs != null ? (
          <Cell px={px} label={t.tour.breakIn}>{ltr(formatClock(position.breakInMs))}</Cell>
        ) : (
          <Cell px={px} label={t.tour.end}>≈ {ltr(finish)}</Cell>
        )}
      </div>
      {corner}
    </div>
  )
}

const fillPlayers = (n: number, word: string) => `${ltr(n)} ${word}`

function Cell({
  label,
  children,
  big = false,
  px,
}: {
  label: string
  children: ReactNode
  big?: boolean
  px: (n: number) => string
}) {
  return (
    <span className="flex flex-col whitespace-nowrap" style={{ gap: px(2) }}>
      <span className="text-text-secondary" style={{ fontSize: px(16), lineHeight: px(20) }}>
        {label}
      </span>
      <span
        className={`font-bold tabular-nums ${big ? 'text-accent' : ''}`}
        style={big ? { fontSize: px(62), lineHeight: px(66) } : { fontSize: px(32), lineHeight: px(36) }}
      >
        {children}
      </span>
    </span>
  )
}

export function useWindowSize(): Size | null {
  const [size, setSize] = useState<Size | null>(null)
  useEffect(() => {
    const read = () => setSize({ width: window.innerWidth, height: window.innerHeight })
    read()
    window.addEventListener('resize', read)
    return () => window.removeEventListener('resize', read)
  }, [])
  return size
}
