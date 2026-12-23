'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLocale } from '@/lib/i18n/locale-context'
import { prepareEveningAction } from '@/app/actions/evening'
import type { NightGame } from '@/lib/calculations/night'
import { rememberHomeGroup } from '@/components/home/group-chips'
import { CashIcon, GOLD, TrophyIcon } from '@/components/home/home-bits'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Button } from '@/components/ui/button'
import { ChevronForward } from '@/components/ui/chevron'
import { Icon } from './bits'

/**
 * An evening of more than one game, once one of them is done: what is closed,
 * and the one button that sums it all up. Games still being played have cards
 * or rows of their own beside it.
 */
export function EveningCard({ groupId, games }: { groupId: string; games: NightGame[] }) {
  const { t } = useLocale()
  const router = useRouter()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const done = games.filter((g) => g.stage !== 'open')
  const left = games.filter((g) => g.stage !== 'closed')
  const ready = left.length === 0

  async function close() {
    if (!ready) return setAsking(true)
    setBusy(true)
    setError('')
    try {
      await prepareEveningAction(games[0].id)
      router.push(`/groups/${groupId}/games/${games[0].id}/evening`)
    } catch (err) {
      console.error('Failed to open the evening:', err)
      setError(t.tour.errors.network)
      setBusy(false)
    }
  }

  return (
    <section
      aria-label={t.tour.eveningNow}
      className={`rounded-xl border bg-surface overflow-hidden ${ready ? 'border-accent/55' : 'border-border/80'}`}
    >
      <div className="divide-y divide-border/80">
        {done.map((g) => (
          <Link
            key={g.id}
            href={`/groups/${groupId}/games/${g.id}${g.stage === 'closed' ? '/results?own=1' : ''}`}
            className="flex items-center gap-3 px-4 py-3 min-h-[60px] active:bg-surface-elevated/80 transition-colors"
          >
            <KindBadge kind={g.kind} />
            <span className="flex-1 min-w-0 truncate text-[15px] font-medium text-text-primary">{g.name}</span>
            {g.stage === 'closed' ? (
              <span className="flex items-center gap-1 text-sm font-semibold text-positive shrink-0">
                <Icon name="check" className="w-4 h-4" />
                {t.tour.isClosed}
              </span>
            ) : (
              <span className="text-sm font-semibold text-warning shrink-0">{t.tour.isOver}</span>
            )}
            <ChevronForward className="shrink-0 ltr:scale-x-[-1]" />
          </Link>
        ))}
      </div>
      <div className="p-3 pt-1.5">
        {error && (
          <p role="alert" className="pb-2 text-[15px] text-negative text-center">
            {error}
          </p>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void close()}
          className={`w-full h-[50px] rounded-xl text-base font-bold active:opacity-85 disabled:opacity-60 ${
            ready ? 'text-black' : 'border border-accent/55 text-accent'
          }`}
          style={ready ? { background: GOLD } : undefined}
        >
          {t.tour.closeEvening}
        </button>
      </div>

      <BottomSheet open={asking} onClose={() => setAsking(false)} title={t.tour.closeFirst}>
        <div className="flex flex-col gap-2">
          {left.map((g) => (
            <Link
              key={g.id}
              href={`/groups/${groupId}/games/${g.id}${g.kind === 'cash' ? '/close' : ''}`}
              className="flex items-center gap-3 rounded-xl border border-border bg-surface-elevated px-4 min-h-[64px] active:opacity-80"
            >
              <KindBadge kind={g.kind} />
              <span className="flex-1 min-w-0 truncate text-base font-semibold">{g.name}</span>
              <ChevronForward className="shrink-0 ltr:scale-x-[-1]" />
            </Link>
          ))}
        </div>
      </BottomSheet>
    </section>
  )
}

const KindBadge = ({ kind }: { kind: NightGame['kind'] }) => (
  <span
    className={`w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 ${
      kind === 'cash' ? 'bg-positive/12 text-positive' : 'bg-accent/12 text-accent'
    }`}
  >
    {kind === 'cash' ? <CashIcon className="w-[18px] h-[18px]" /> : <TrophyIcon className="w-[18px] h-[18px]" />}
  </span>
)

/** Under a closed game while others of its evening go on: saved, and back to them. */
export function BackToEvening({
  groupId,
  disabled = false,
  plain = false,
}: {
  groupId: string
  disabled?: boolean
  /** Without the line that says it is saved. */
  plain?: boolean
}) {
  const { t } = useLocale()
  const router = useRouter()
  return (
    <>
      {!plain && (
        <p role="status" className="flex items-center justify-center gap-2 pb-1 text-[15px] font-semibold text-positive text-center">
          <Icon name="check" className="w-[18px] h-[18px] shrink-0" />
          {t.tour.settledLater}
        </p>
      )}
      <Button
        fullWidth
        size="lg"
        className="min-h-14 rounded-xl"
        disabled={disabled}
        onClick={() => {
          rememberHomeGroup(groupId)
          router.push('/groups')
        }}
      >
        {t.tour.backToEvening}
      </Button>
    </>
  )
}
