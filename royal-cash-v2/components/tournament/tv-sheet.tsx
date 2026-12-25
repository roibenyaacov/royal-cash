'use client'

import { useCallback, useEffect, useState } from 'react'
import { useLocale } from '@/lib/i18n/locale-context'
import { fill } from '@/lib/i18n/fill'
import { createClient } from '@/lib/supabase/client'
import {
  claimTv,
  listGroupTvs,
  renameTv,
  revokeTv,
  showOnTv,
  TournamentError,
} from '@/lib/db/tournaments'
import type { TvDevice } from '@/lib/tournament/types'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Toggle } from '@/components/ui/toggle'
import { errorText, Icon, ltr } from './bits'

/** Put the clock on a television: a saved one in a tap, a new one by its code. */
export function TvSheet({
  onClose,
  groupId,
  gameId,
  onFullscreen,
  pot,
}: {
  onClose: () => void
  groupId: string
  gameId: string
  onFullscreen: () => void
  /** The host's choice to show the pot; absent for everyone else. */
  pot?: { shown: boolean; onChange: (shown: boolean) => void; disabled: boolean }
}) {
  const { t } = useLocale()
  const [tvs, setTvs] = useState<TvDevice[] | null>(null)
  const [managing, setManaging] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [typing, setTyping] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    listGroupTvs(createClient(), groupId)
      .then(setTvs)
      .catch(() => setTvs((prev) => prev ?? []))
  }, [groupId])
  useEffect(load, [load])

  async function act(run: () => Promise<unknown>): Promise<boolean> {
    if (busy) return false
    setBusy(true)
    setError('')
    try {
      await run()
      load()
      return true
    } catch (err) {
      setError(errorText(t, err instanceof TournamentError ? err.code : 'network'))
      return false
    } finally {
      setBusy(false)
    }
  }

  return (
    <BottomSheet open onClose={onClose} title={t.tour.tv.show}>
      <div className="flex flex-col gap-5">
        {error && (
          <p role="alert" className="text-[15px] text-negative">
            {error}
          </p>
        )}

        {tvs?.map((tv) => {
          const here = tv.game_id === gameId
          return (
            <div key={tv.id} className="flex flex-col gap-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy || here}
                  onClick={() => act(() => showOnTv(createClient(), tv.id, gameId))}
                  className={`flex-1 min-w-0 min-h-[72px] rounded-xl px-4 flex items-center gap-3.5 text-lg font-semibold active:brightness-90 ${
                    here ? 'bg-accent/12 border border-accent/40 text-accent' : 'bg-accent text-black'
                  }`}
                >
                  <Icon name="tv" className="w-7 h-7" />
                  <span className="flex-1 truncate text-start">{tv.name}</span>
                  <span>{here ? t.tour.tv.showing : t.tour.tv.showHere}</span>
                </button>
                <button
                  type="button"
                  aria-label={fill(t.tour.tv.manage, { name: tv.name })}
                  aria-expanded={managing === tv.id}
                  onClick={() => {
                    setManaging(managing === tv.id ? null : tv.id)
                    setName(tv.name)
                  }}
                  className="w-12 rounded-xl bg-surface-elevated border border-border flex items-center justify-center active:brightness-90"
                >
                  <Icon name="dots" />
                </button>
              </div>
              {managing === tv.id && (
                <div className="home-reveal flex flex-col gap-3 rounded-xl bg-surface-elevated p-4">
                  <Input
                    label={t.tour.tv.name}
                    value={name}
                    maxLength={40}
                    className="bg-surface"
                    onChange={(e) => setName(e.target.value)}
                  />
                  <Button
                    variant="secondary"
                    disabled={busy || !name.trim() || name.trim() === tv.name}
                    onClick={() =>
                      act(() => renameTv(createClient(), tv.id, name)).then((ok) => ok && setManaging(null))
                    }
                  >
                    {t.tour.tv.rename}
                  </Button>
                  {here && (
                    <Button variant="secondary" disabled={busy} onClick={() => act(() => showOnTv(createClient(), tv.id, null))}>
                      {t.tour.tv.stop}
                    </Button>
                  )}
                  <Button variant="danger" disabled={busy} onClick={() => act(() => revokeTv(createClient(), tv.id))}>
                    {t.tour.tv.disconnect}
                  </Button>
                </div>
              )}
            </div>
          )
        })}

        <div className="rounded-xl bg-surface-elevated p-4 flex flex-col gap-3.5">
          <h3 className="text-[17px] font-semibold">{t.tour.tv.newTv}</h3>
          {[
            <>
              {t.tour.tv.openOnIt} <b className="font-semibold text-accent">{ltr('royalcash.app/tv')}</b>
            </>,
            t.tour.tv.scan,
          ].map((step, i) => (
            <div key={i} className="flex items-center gap-3 text-base">
              <span className="w-8 h-8 rounded-full bg-accent/15 text-accent font-bold flex items-center justify-center shrink-0">
                {i + 1}
              </span>
              <span>{step}</span>
            </div>
          ))}
          <p className="text-[15px] text-text-secondary">{t.tour.tv.onlyOnce}</p>
          {typing ? (
            <form
              className="home-reveal flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                void act(() => claimTv(createClient(), code, gameId, t.tour.tv.defaultName)).then((ok) => {
                  setCode('')
                  if (ok) setTyping(false)
                })
              }}
            >
              <input
                aria-label={t.tour.tv.code}
                autoFocus
                dir="ltr"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                className="flex-1 min-w-0 h-14 rounded-[10px] bg-surface border border-border text-center text-2xl font-bold tracking-[0.4em] tabular-nums focus:outline-none focus:border-accent"
              />
              <Button type="submit" disabled={code.length !== 4 || busy} className="min-w-24">
                {t.tour.tv.connect}
              </Button>
            </form>
          ) : (
            <Button variant="secondary" onClick={() => setTyping(true)}>
              {t.tour.tv.typeCode}
            </Button>
          )}
        </div>

        {pot && (
          <Toggle checked={pot.shown} onChange={pot.onChange} disabled={pot.disabled} label={t.tour.tv.showPot} />
        )}

        <Button variant="secondary" size="lg" className="gap-2.5" onClick={onFullscreen}>
          <Icon name="expand" />
          {t.tour.tv.phoneFullscreen}
        </Button>
      </div>
    </BottomSheet>
  )
}
