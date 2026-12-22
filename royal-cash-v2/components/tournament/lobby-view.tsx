'use client'

import { useState } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { fill } from '@/lib/i18n/fill'
import { createClient } from '@/lib/supabase/client'
import { addGamePlayer, removeGamePlayer } from '@/lib/db/games'
import { generateGroupInviteLink } from '@/app/actions/invites'
import { getGroupInviteUrl } from '@/lib/site-url'
import { isNativePlatform } from '@/lib/native/platform'
import { shareText } from '@/lib/native/share'
import { estimateFinish, formatClock, formatHour } from '@/lib/tournament/clock'
import { dayMonth, daysUntil, weekday } from '@/lib/tournament/setup'
import type { TournamentState } from '@/lib/tournament/types'
import { PlayerAvatar } from '@/components/games/player-avatar'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Button } from '@/components/ui/button'
import { ChevronForward } from '@/components/ui/chevron'
import {
  ActionBar,
  blindsOf,
  cardClass,
  cash,
  DashedButton,
  Fact,
  GoldCard,
  Icon,
  ltr,
  SectionHead,
  thousands,
} from './bits'
import { NewPlayerForm } from './new-player-sheet'
import type { TourPlayer } from './tour-player'

/** Before the start: what will be played, and who is in. */
export function LobbyView({
  state,
  now,
  scheduled,
  people,
  roster,
  groupId,
  onPerson,
  onChanged,
  onNotice,
  onTv,
}: {
  state: TournamentState
  now: number | null
  /** Planned for later, and the hour has not come. */
  scheduled: boolean
  people: Map<string, TourPlayer>
  roster: TourPlayer[]
  groupId: string
  onPerson: (p: TourPlayer) => void
  onChanged: () => Promise<void>
  onNotice: (text: string) => void
  onTv: () => void
}) {
  const { t, locale } = useLocale()
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)

  // Hours are the phone's own, and the server does not know its time zone.
  const start = scheduled && now ? Date.parse(state.scheduled_at!) : now
  const first = state.levels.find((l) => l.kind === 'level')
  const seated = new Set(state.players.map((p) => p.player_id))
  const free = roster.filter((p) => !seated.has(p.id))
  const days = start && now ? daysUntil(new Date(start), new Date(now)) : 0
  const inDays =
    days <= 0
      ? t.tour.today
      : days === 1
        ? t.tour.tomorrow
        : days === 2
          ? t.tour.inTwoDays
          : fill(t.tour.inDays, { n: ltr(days) })

  async function change(playerId: string, run: () => Promise<void>) {
    if (busy) return
    setBusy(playerId)
    try {
      await run()
      await onChanged()
    } catch (err) {
      console.error('Failed to change the players:', err)
      onNotice(t.tour.errors.other)
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <div className={scheduled ? 'pt-2.5' : ''}>
        <GoldCard>
          <div className={`flex flex-col items-center tabular-nums pb-4 border-b border-border ${scheduled ? 'min-h-[149px]' : ''}`}>
            <span className="text-xl font-semibold text-text-secondary">
              {scheduled
                ? start && `${weekday(new Date(start), locale)} ${ltr(dayMonth(new Date(start)))}`
                : fill(t.tour.levelN, { n: ltr(1) })}
            </span>
            <span dir="ltr" className="text-[72px] leading-[76px] font-bold tracking-[-0.02em]">
              {scheduled ? start && formatHour(start) : formatClock((state.levels[0]?.duration_sec ?? 0) * 1000)}
            </span>
            {scheduled ? (
              <span className="text-xl font-semibold text-accent">{now && inDays}</span>
            ) : (
              <span className="text-[34px] leading-10 font-bold text-accent">{first && blindsOf(first)}</span>
            )}
          </div>
          <div className="grid grid-cols-3 pt-3.5">
            <Fact label={t.tour.buyIn}>{cash(state.buy_in, t, state.currency)}</Fact>
            <Fact label={t.tour.stack}>{thousands(state.starting_stack)}</Fact>
            <Fact label={t.tour.end}>≈ {start && now && ltr(formatHour(estimateFinish(state, state.players.length, 0, start)))}</Fact>
          </div>
        </GoldCard>
      </div>

      {!scheduled && (
        <button
          type="button"
          onClick={onTv}
          className="min-h-[60px] rounded-xl bg-surface border border-border px-4 flex items-center gap-3 text-base active:bg-surface-elevated"
        >
          <Icon name="tv" className="w-6 h-6 text-accent" />
          <span className="flex-1 text-start">{t.tour.tv.show}</span>
          <ChevronForward className="text-text-secondary" />
        </button>
      )}

      <section className="flex flex-col gap-3 pt-2">
        <SectionHead title={t.tour.participants} count={state.players.length} />
        {state.players.length > 0 && (
          <div className={cardClass}>
            {state.players.map(({ player_id }) => {
              const p = people.get(player_id)
              return (
                <div key={player_id} className="min-h-[52px] ps-4 pe-1 flex items-center gap-3">
                  <PlayerAvatar playerId={p?.avatarSeed ?? player_id} imageUrl={p?.imageUrl} name={p?.name} size={34} />
                  <span className="flex-1 min-w-0 truncate text-base">{p?.name ?? ''}</span>
                  <button
                    type="button"
                    aria-label={fill(t.tour.removePlayer, { name: p?.name ?? '' })}
                    disabled={busy != null}
                    onClick={() => change(player_id, () => removeGamePlayer(createClient(), state.game_id, player_id))}
                    className="w-11 h-11 flex items-center justify-center text-text-secondary active:text-negative disabled:opacity-40"
                  >
                    <Icon name="x" className="w-[18px] h-[18px]" />
                  </button>
                </div>
              )
            })}
          </div>
        )}
        <DashedButton onClick={() => setAdding(true)}>{t.tour.addPlayer}</DashedButton>
      </section>

      <BottomSheet open={adding} onClose={() => setAdding(false)} title={t.tour.addPlayer}>
        <div className="flex flex-col gap-5">
          {free.length === 0 ? (
            <p className="text-base text-text-secondary">{t.tour.everyoneIn}</p>
          ) : (
            <div className="grid grid-cols-4 gap-x-1 gap-y-3.5">
              {free.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={busy != null}
                  onClick={() => change(p.id, () => addGamePlayer(createClient(), state.game_id, p.id))}
                  className={`min-w-0 flex flex-col items-center gap-1.5 active:scale-95 transition-transform ${busy === p.id ? 'opacity-50' : ''}`}
                >
                  <PlayerAvatar playerId={p.avatarSeed} imageUrl={p.imageUrl} name={p.name} size={52} />
                  <span className="w-full truncate text-center text-[15px]">{p.name}</span>
                </button>
              ))}
            </div>
          )}
          <NewPlayerForm
            groupId={groupId}
            onAdded={async (p) => {
              onPerson(p)
              await addGamePlayer(createClient(), state.game_id, p.id)
              await onChanged()
              setAdding(false)
            }}
          />
        </div>
      </BottomSheet>
    </>
  )
}

export function LobbyActions({
  state,
  scheduled,
  groupId,
  busy,
  onStart,
  onNotice,
}: {
  state: TournamentState
  scheduled: boolean
  groupId: string
  busy: boolean
  onStart: () => void
  onNotice: (text: string) => void
}) {
  const { t, locale } = useLocale()
  const [sharing, setSharing] = useState(false)
  const tooFew = state.players.length < 2

  async function invite() {
    if (sharing || !state.scheduled_at) return
    setSharing(true)
    // A browser opens a window only inside the tap; it is filled in after.
    const tab = isNativePlatform() ? null : window.open('', '_blank')
    try {
      const { token } = await generateGroupInviteLink(groupId, { role: 'member' })
      const at = new Date(state.scheduled_at)
      const text = fill(t.tour.inviteText, {
        name: state.name,
        day: `${weekday(at, locale)} ${dayMonth(at)}`,
        time: formatHour(at.getTime()),
        buyIn: `${t.currency[state.currency] ?? '₪'}${thousands(state.buy_in)}`,
        url: getGroupInviteUrl(token),
      })
      const wa = `https://wa.me/?text=${encodeURIComponent(text)}`
      if (tab) {
        tab.opener = null
        tab.location.href = wa
      } else if ((await shareText(text, state.name)) === 'unavailable') {
        window.open(wa, '_blank', 'noopener,noreferrer')
      }
    } catch (err) {
      console.error('Failed to invite:', err)
      tab?.close()
      onNotice(t.tour.errors.other)
    } finally {
      setSharing(false)
    }
  }

  return (
    <ActionBar>
      {scheduled && (
        <Button fullWidth size="lg" className="min-h-14 rounded-xl gap-2" onClick={invite} disabled={sharing}>
          <Icon name="share" className="w-[18px] h-[18px]" />
          {t.tour.invite}
        </Button>
      )}
      {tooFew && <p className="text-[15px] text-text-secondary text-center">{t.tour.needTwo}</p>}
      <Button
        fullWidth
        size="lg"
        variant={scheduled ? 'secondary' : 'primary'}
        className={scheduled ? '' : 'min-h-14 rounded-xl gap-2'}
        onClick={onStart}
        disabled={busy || tooFew}
      >
        {scheduled ? (
          t.tour.startNow
        ) : (
          <>
            <Icon name="play" className="w-[18px] h-[18px]" />
            {t.tour.start}
          </>
        )}
      </Button>
    </ActionBar>
  )
}
