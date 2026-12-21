'use client'

import Link from 'next/link'
import { useLocale } from '@/lib/i18n/locale-context'
import { PlayerAvatar } from '@/components/games/player-avatar'
import type { BoardRow, HotPlayer, NightSummary } from '@/lib/display/home-board'
import type { Currency } from '@/lib/domain/types'
import { FormBars, money, SectionTitle } from './home-bits'

export type HomePlayer = {
  id: string
  name: string
  /** What PlayerAvatar seeds the sheep with: the linked user, else the player. */
  avatarSeed: string
  imageUrl: string | null
  linked: boolean
}

function Avatar({ p, size }: { p: HomePlayer | undefined; size: number }) {
  if (!p) return <span className="rounded-full bg-surface-elevated" style={{ width: size, height: size }} />
  return <PlayerAvatar playerId={p.avatarSeed} imageUrl={p.imageUrl} name={p.name} size={size} />
}

// ---------------------------------------------------------------------------
// Who is on fire: the best run over the last three nights.
// ---------------------------------------------------------------------------
export function HotPlayerCard({
  hot,
  player,
  currency,
}: {
  hot: HotPlayer
  player: HomePlayer | undefined
  currency: Currency
}) {
  const { t } = useLocale()
  const symbol = t.currency[currency] ?? '₪'
  return (
    <section>
      <SectionTitle title={<>🔥 {t.home.onFire}</>} />
      <div
        className="rounded-2xl border border-orange-400/35 p-4 flex items-center gap-3.5"
        style={{
          background:
            'linear-gradient(120deg, rgba(248,113,113,0.10), rgba(251,191,36,0.06) 45%, #1a1a1a 75%)',
        }}
      >
        <span className="relative shrink-0 rounded-full p-[3px]" style={{ background: 'conic-gradient(#f97316, #fbbf24, #f97316)' }}>
          <span className="block rounded-full ring-[3px] ring-surface">
            <Avatar p={player} size={54} />
          </span>
          <span className="home-flame absolute -bottom-1 -start-1 text-[20px]" aria-hidden>🔥</span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[18px] font-extrabold text-text-primary truncate">{player?.name ?? '—'}</p>
          <p className="text-[13px] text-text-secondary truncate">
            {hot.streak >= 2 ? t.home.streak.replace('{n}', String(hot.streak)) : t.home.upLately}
          </p>
          <div className="mt-1.5">
            <FormBars form={hot.form} />
          </div>
        </div>
        <div className="text-end shrink-0">
          <p dir="ltr" className="text-[20px] font-extrabold text-positive tabular-nums">
            {money(hot.net, symbol, true)}
          </p>
          <p className="text-[11px] text-text-muted">{t.home.lastThree}</p>
        </div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------
// The group table.
// ---------------------------------------------------------------------------
export function GroupBoard({
  rows,
  players,
  currency,
  nights,
  historyHref,
}: {
  rows: BoardRow[]
  players: Map<string, HomePlayer>
  currency: Currency
  nights: number
  historyHref: string
}) {
  const { t } = useLocale()
  const symbol = t.currency[currency] ?? '₪'
  const top = rows.slice(0, 5)
  return (
    <section>
      <SectionTitle
        title={
          <>
            {t.home.table}
            <span className="text-text-muted font-normal"> · {t.home.tableHint.replace('{n}', String(nights))}</span>
          </>
        }
        action={
          <Link href={historyHref} className="text-[13px] text-accent">
            {t.home.history}
          </Link>
        }
      />
      {top.length === 0 ? (
        <p className="rounded-2xl bg-surface border border-border px-4 py-6 text-center text-sm text-text-muted">
          {t.home.tableEmpty}
        </p>
      ) : (
        <div className="rounded-2xl bg-surface border border-border overflow-hidden">
          {top.map((r, i) => {
            const p = players.get(r.playerId)
            return (
              <div
                key={r.playerId}
                className={`flex items-center gap-3 px-4 py-2.5 ${i ? 'border-t border-border' : ''}`}
                style={i === 0 ? { background: 'linear-gradient(270deg, rgba(201,168,76,0.09), transparent)' } : undefined}
              >
                <span className={`w-4 text-center text-[14px] font-bold tabular-nums ${i === 0 ? 'text-accent' : 'text-text-muted'}`}>
                  {i + 1}
                </span>
                <span className="relative shrink-0">
                  {i === 0 && (
                    <span className="absolute -top-3 left-1/2 -translate-x-1/2 -rotate-12 text-[15px] z-10" aria-hidden>
                      👑
                    </span>
                  )}
                  <Avatar p={p} size={38} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-text-primary truncate flex items-center gap-1.5">
                    <span className="truncate">{p?.name ?? '—'}</span>
                    {r.streak >= 2 && (
                      <span className="shrink-0 text-[11px] font-bold text-orange-400 bg-orange-400/12 px-1.5 py-px rounded-full">
                        🔥{r.streak}
                      </span>
                    )}
                  </p>
                  <div className="mt-1">
                    <FormBars form={r.form} small />
                  </div>
                </div>
                <span
                  dir="ltr"
                  className={`text-[15px] font-bold tabular-nums ${r.net >= 0 ? 'text-positive' : 'text-negative'}`}
                >
                  {money(r.net, symbol, true)}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

// ---------------------------------------------------------------------------
// Recent nights: one card each, scrolling sideways.
// ---------------------------------------------------------------------------
export function RecentNights({
  nights,
  players,
  currency,
  groupId,
}: {
  nights: NightSummary[]
  players: Map<string, HomePlayer>
  currency: Currency
  groupId: string
}) {
  const { t } = useLocale()
  const symbol = t.currency[currency] ?? '₪'
  if (nights.length === 0) return null
  return (
    <section>
      <SectionTitle title={t.home.recentNights} />
      <div className="-mx-4 px-4 flex gap-2.5 overflow-x-auto no-scrollbar snap-x snap-mandatory">
        {nights.map((n) => {
          const w = n.winnerId ? players.get(n.winnerId) : undefined
          const date = new Date(`${n.date}T12:00:00`).toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit' })
          return (
            <Link
              key={n.gameId}
              href={`/groups/${groupId}/games/${n.gameId}/results`}
              className="snap-start shrink-0 w-[200px] rounded-2xl bg-surface border border-border p-3.5 active:bg-surface-elevated transition-colors"
            >
              <div className="flex items-center justify-between text-[12px] text-text-muted">
                <span className="tabular-nums">{date}</span>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                    n.kind === 'tournament' ? 'bg-accent/12 text-accent' : 'bg-surface-elevated text-text-secondary'
                  }`}
                >
                  {n.kind === 'tournament' ? t.home.tournament : t.home.cashTable}
                </span>
              </div>
              <div className="flex items-center gap-2.5 mt-3">
                <Avatar p={w} size={36} />
                <div className="min-w-0">
                  <p className="text-[15px] font-bold text-text-primary truncate">
                    {w ? `🏆 ${w.name}` : t.home.noWinner}
                  </p>
                  {n.winnerNet > 0 && (
                    <p dir="ltr" className="text-[13px] font-bold text-positive tabular-nums text-end">
                      {money(n.winnerNet, symbol, true)}
                    </p>
                  )}
                </div>
              </div>
              <p className="text-[12px] text-text-muted mt-2.5 pt-2.5 border-t border-border">
                {t.home.pot} <span dir="ltr" className="tabular-nums">{money(n.pot, symbol)}</span> · {n.players}{' '}
                {n.kind === 'tournament' ? t.home.entries : t.home.players}
              </p>
            </Link>
          )
        })}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------
// The roster as a row of faces, invite first.
// ---------------------------------------------------------------------------
export function PlayersStrip({
  players,
  manageHref,
  onInvite,
}: {
  players: HomePlayer[]
  manageHref: string
  onInvite: () => void
}) {
  const { t } = useLocale()
  return (
    <section>
      <SectionTitle
        title={t.home.roster}
        action={
          <Link href={manageHref} className="text-[13px] text-accent">
            {t.home.manage}
          </Link>
        }
      />
      <div className="-mx-4 px-4 flex gap-3.5 overflow-x-auto no-scrollbar">
        <button type="button" onClick={onInvite} className="shrink-0 w-14 flex flex-col items-center gap-1.5">
          <span className="w-[52px] h-[52px] rounded-full border-[1.5px] border-dashed border-accent/60 text-accent flex items-center justify-center text-2xl leading-none">
            +
          </span>
          <span className="text-[12px] text-text-secondary">{t.home.invite}</span>
        </button>
        {players.map((p) => (
          <Link key={p.id} href={manageHref} className="shrink-0 w-14 flex flex-col items-center gap-1.5">
            <span className="relative">
              <Avatar p={p} size={52} />
              {p.linked && (
                <span className="absolute bottom-0 start-0 w-3 h-3 rounded-full bg-positive ring-2 ring-bg" />
              )}
            </span>
            <span className="text-[12px] text-text-secondary truncate max-w-full">{p.name}</span>
          </Link>
        ))}
      </div>
    </section>
  )
}
