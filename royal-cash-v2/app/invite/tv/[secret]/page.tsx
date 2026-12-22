'use client'

import { use, useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/use-auth'
import { useLocale } from '@/lib/i18n/locale-context'
import { createClient } from '@/lib/supabase/client'
import { getMyActiveGames } from '@/lib/db/games'
import { claimTv, getTournamentStatuses, TournamentError } from '@/lib/db/tournaments'
import { isOAuthCancelled } from '@/lib/native/oauth-bridge'
import { errorText, Icon } from '@/components/tournament/bits'
import { AppleIcon } from '@/components/ui/apple-icon'
import { Button } from '@/components/ui/button'
import { GoogleIcon } from '@/components/ui/google-icon'
import { Loading } from '@/components/ui/loading'
import type { Game } from '@/lib/domain/types'

type Step =
  | { kind: 'loading' }
  | { kind: 'pick'; games: Game[] }
  | { kind: 'none' }
  | { kind: 'done'; game: Game }
  | { kind: 'error'; text: string }

// Where the QR code on a television leads. It sits under /invite because
// those links already open the installed app. With one tournament open there
// is nothing to ask: it goes straight to the screen that was scanned.
export default function ClaimTvPage({ params }: { params: Promise<{ secret: string }> }) {
  const { secret } = use(params)
  const router = useRouter()
  const { t } = useLocale()
  const { user, loading, signInWithGoogle, signInWithApple } = useAuth()
  const [step, setStep] = useState<Step>({ kind: 'loading' })
  const asked = useRef(false)

  const claim = useCallback(
    async (game: Game) => {
      setStep({ kind: 'loading' })
      try {
        await claimTv(createClient(), secret, game.id, t.tour.tv.defaultName)
        setStep({ kind: 'done', game })
      } catch (err) {
        setStep({
          kind: 'error',
          text: errorText(t, err instanceof TournamentError ? err.code : 'network'),
        })
      }
    },
    [secret, t],
  )

  useEffect(() => {
    if (!user || asked.current) return
    asked.current = true
    void (async () => {
      try {
        const supabase = createClient()
        const open = (await getMyActiveGames(supabase)).filter((g) => g.kind === 'tournament')
        const statuses = await getTournamentStatuses(supabase, open)
        const running = open.filter((g) => ['running', 'paused'].includes(statuses.get(g.id)?.state ?? ''))
        const waiting = open.filter((g) => statuses.get(g.id)?.state === 'lobby')
        const games = [...running, ...waiting]
        if (games.length === 0) setStep({ kind: 'none' })
        else if (games.length === 1) await claim(games[0])
        else setStep({ kind: 'pick', games })
      } catch {
        setStep({ kind: 'error', text: t.tour.errors.network })
      }
    })()
  }, [user, claim, t])

  async function signIn(provider: 'google' | 'apple') {
    try {
      const next = `/invite/tv/${secret}`
      await (provider === 'apple' ? signInWithApple(next) : signInWithGoogle(next))
    } catch (err) {
      if (!isOAuthCancelled(err)) setStep({ kind: 'error', text: t.tour.errors.other })
    }
  }

  return (
    <main className="flex-1 min-h-[80dvh] flex flex-col items-center justify-center gap-6 px-6 text-center">
      <span
        className={`w-20 h-20 rounded-[24px] border flex items-center justify-center ${
          step.kind === 'done' ? 'border-positive/45 text-positive' : 'border-accent/45 text-accent'
        }`}
      >
        <Icon name={step.kind === 'done' ? 'check' : 'tv'} className="w-10 h-10" />
      </span>

      {!loading && !user ? (
        <>
          <h1 className="text-xl font-bold">{t.tour.tv.signIn}</h1>
          <div className="w-full max-w-sm flex flex-col gap-3">
            <Button size="lg" fullWidth className="gap-2.5" onClick={() => signIn('google')}>
              <GoogleIcon className="w-5 h-5" />
              Google
            </Button>
            <Button size="lg" fullWidth variant="secondary" className="gap-2.5" onClick={() => signIn('apple')}>
              <AppleIcon className="w-5 h-5" />
              Apple
            </Button>
          </div>
        </>
      ) : step.kind === 'loading' ? (
        <Loading />
      ) : step.kind === 'pick' ? (
        <>
          <h1 className="text-xl font-bold">{t.tour.tv.pickTitle}</h1>
          <div className="w-full max-w-sm flex flex-col gap-3">
            {step.games.map((g, i) => (
              <Button key={g.id} size="lg" fullWidth variant={i === 0 ? 'primary' : 'secondary'} onClick={() => claim(g)}>
                {g.name}
              </Button>
            ))}
          </div>
        </>
      ) : step.kind === 'done' ? (
        <>
          <h1 className="text-xl font-bold">{t.tour.tv.connected}</h1>
          <Button
            size="lg"
            className="min-w-52"
            onClick={() => router.replace(`/groups/${step.game.group_id}/games/${step.game.id}`)}
          >
            {t.tour.tv.toTournament}
          </Button>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-xl font-bold">
              {step.kind === 'none' ? t.tour.tv.noTournament : step.text}
            </h1>
            {step.kind === 'none' && <p className="text-base text-text-secondary">{t.tour.tv.noTournamentHint}</p>}
          </div>
          <Button size="lg" className="min-w-52" onClick={() => router.replace('/groups')}>
            {t.home.myGroups}
          </Button>
        </>
      )}
    </main>
  )
}
