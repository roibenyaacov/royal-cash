'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import Image from 'next/image'
import { QRCodeSVG } from 'qrcode.react'
import { useLocale } from '@/lib/i18n/locale-context'
import { createClient } from '@/lib/supabase/client'
import {
  createTvPairing,
  getTournamentDisplay,
  TournamentError,
  type TvPairing,
} from '@/lib/db/tournaments'
import { getSiteUrl } from '@/lib/site-url'
import { unlockSound } from '@/lib/tournament/sound'
import type { TournamentDisplay } from '@/lib/tournament/types'
import { useServerClock } from '@/hooks/use-server-clock'
import { useTournamentSound } from '@/hooks/use-tournament-sound'
import { useWakeLock } from '@/hooks/use-wake-lock'
import { BigClock, useWindowSize } from './big-clock'
import { cash, Icon } from './bits'

const TOKEN_KEY = 'rc_tv_token'
const POLL_MS = 2_000
/** With no answer for this long the clock is still right, but may be behind on changes. */
const LATE_MS = 10_000

type Show = Extract<TournamentDisplay, { status: 'show' }>
type View =
  | { kind: 'loading' }
  | { kind: 'pairing'; code: string; secret: string }
  | { kind: 'waiting' }
  | { kind: 'show'; display: Show }

const readToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}
const writeToken = (token: string | null) => {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // Without storage the TV works until it is closed, and then pairs again.
  }
}

export function TvScreen() {
  const { t } = useLocale()
  const [view, setView] = useState<View>({ kind: 'loading' })
  const [late, setLate] = useState(false)
  const token = useRef<string | null>(null)
  const show = view.kind === 'show' ? view.display : null
  const clock = useServerClock(show)
  const { sync } = clock
  const sound = useTournamentSound(show, clock.elapsedMs, clock.now != null)
  useWakeLock(true)

  const pair = useCallback(async (): Promise<TvPairing> => {
    const answer = await createTvPairing(createClient(), token.current)
    if (answer.status === 'unpaired') {
      token.current = answer.device_token
      writeToken(answer.device_token)
      setView({ kind: 'pairing', code: answer.code, secret: answer.secret })
    }
    return answer
  }, [])

  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    let lastAnswer = Date.now()
    let hasCode = false
    token.current = readToken()

    async function step() {
      try {
        if (!token.current) {
          await pair()
          hasCode = true
        } else {
          const sentAt = Date.now()
          const answer = await getTournamentDisplay(createClient(), token.current)
          if (stopped) return
          if (answer.status === 'unpaired') {
            // Opened again before anyone scanned, or the five minutes passed.
            if (!hasCode || answer.code_expired) {
              await pair()
              hasCode = true
            }
          } else if (answer.status === 'waiting') {
            setView({ kind: 'waiting' })
          } else {
            sync(sentAt, answer.server_now_ms)
            setView({ kind: 'show', display: answer })
          }
        }
        lastAnswer = Date.now()
        setLate(false)
      } catch (err) {
        if (err instanceof TournamentError && err.code === 'unknown_device') {
          // Disconnected from a phone: back to showing a code.
          token.current = null
          hasCode = false
          writeToken(null)
        } else if (Date.now() - lastAnswer > LATE_MS) setLate(true)
      }
      if (!stopped) timer = setTimeout(step, POLL_MS)
    }
    void step()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [pair, sync])

  // The first press of anything turns on sound and full screen; browsers
  // allow neither without one.
  useEffect(() => {
    const press = () => {
      unlockSound()
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {})
      }
    }
    window.addEventListener('click', press)
    window.addEventListener('keydown', press)
    return () => {
      window.removeEventListener('click', press)
      window.removeEventListener('keydown', press)
    }
  }, [])

  if (show) {
    return (
      <BigClock
        face={{ ...show, pot: show.pot == null ? null : cash(show.pot, t, 'ILS') }}
        elapsedMs={clock.elapsedMs}
        now={clock.now}
        corner={
          (late || !sound.unlocked) && (
            <span className="absolute inset-x-0 bottom-[27%] flex justify-center gap-[2vw] text-[max(14px,1.5vw)] text-text-secondary">
              {late ? <span className="text-warning">{t.tour.connecting}</span> : t.tour.tv.soundLocked}
            </span>
          )
        }
      />
    )
  }

  return (
    <TvFrame>
      {(px) =>
        view.kind === 'pairing' ? (
          <>
            <div className="flex flex-col" style={{ gap: px(18) }}>
              <Logo size={px(56)} />
              <h1 className="font-bold" style={{ fontSize: px(46), lineHeight: px(54) }}>
                {t.tour.tv.scanAndGo}
              </h1>
              <p className="flex items-center" style={{ gap: px(22), fontSize: px(26) }}>
                <span className="text-text-secondary">{t.tour.tv.orCode}</span>
                <span dir="ltr" className="font-bold text-accent tabular-nums" style={{ fontSize: px(58), lineHeight: px(64), letterSpacing: '0.16em' }}>
                  {view.code}
                </span>
              </p>
              {late && (
                <p className="text-warning" style={{ fontSize: px(18) }}>
                  {t.tour.connecting}
                </p>
              )}
            </div>
            <div className="bg-white shrink-0" style={{ padding: px(17), borderRadius: px(16), width: px(290), height: px(290) }}>
              <QRCodeSVG
                value={`${getSiteUrl()}/invite/tv/${view.secret}`}
                level="M"
                style={{ width: '100%', height: '100%', display: 'block' }}
              />
            </div>
          </>
        ) : (
          <div className="w-full flex flex-col items-center text-center" style={{ gap: px(18) }}>
            <Logo size={px(72)} />
            {view.kind === 'waiting' ? (
              <>
                <h1 className="flex items-center font-bold" style={{ gap: px(14), fontSize: px(40), lineHeight: px(48) }}>
                  <Icon name="check" className="w-[1em] h-[1em] text-positive" />
                  {t.tour.tv.ready}
                </h1>
                <p className="text-text-secondary" style={{ fontSize: px(24), lineHeight: px(32) }}>
                  {t.tour.tv.readyHint}
                </p>
              </>
            ) : (
              late && (
                <p className="text-warning" style={{ fontSize: px(24) }}>
                  {t.tour.connecting}
                </p>
              )
            )}
          </div>
        )
      }
    </TvFrame>
  )
}

function Logo({ size }: { size: string }) {
  return <Image src="/logo.png" alt="Royal Cash" width={200} height={64} className="w-auto object-contain self-start last:self-center" style={{ height: size }} priority />
}

function TvFrame({ children }: { children: (px: (n: number) => string) => ReactNode }) {
  const size = useWindowSize()
  if (!size) return null
  const u = Math.min(size.width / 844, size.height / 390)
  return (
    <div className="fixed inset-0 z-[70] bg-bg px-[7.5%] py-[5%] flex items-center justify-between">
      {children((n) => `${n * u}px`)}
    </div>
  )
}
