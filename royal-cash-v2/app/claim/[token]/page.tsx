'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useLocale } from '@/lib/i18n/locale-context'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Loading } from '@/components/ui/loading'
import { useAuth } from '@/hooks/use-auth'
import { isOAuthCancelled } from '@/lib/native/oauth-bridge'
import { AppleIcon } from '@/components/ui/apple-icon'
import {
  consumeClaimAfterAuth,
  markClaimAfterAuth,
  shouldResumeAfterAuth,
} from '@/lib/auth/redirect-flags'
import { createClient } from '@/lib/supabase/client'

type ClaimState = 'loading' | 'ready' | 'claiming' | 'success' | 'error'

function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in vars ? vars[key] : `{${key}}`,
  )
}

export default function ClaimPlayerPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { t } = useLocale()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user, loading: authLoading, signInWithGoogle, signInWithApple } = useAuth()
  const [state, setState] = useState<ClaimState>('loading')
  const [playerName, setPlayerName] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [groupId, setGroupId] = useState('')
  const [token, setToken] = useState('')
  const autoClaimAttempted = useRef(false)

  useEffect(() => {
    params.then((p) => setToken(p.token))
  }, [params])

  useEffect(() => {
    if (!token) return

    async function checkToken() {
      const supabase = createClient()
      const { data, error } = await supabase.rpc('get_claim_invite_info', {
        claim_token: token,
      })

      if (error || !data) {
        setState('error')
        setErrorMsg(t.invites.invalidLink)
        return
      }

      if (data.error === 'token_expired') {
        setState('error')
        setErrorMsg(t.invites.expiredLink)
        return
      }

      if (data.error === 'player_already_linked') {
        setState('error')
        setErrorMsg(t.invites.playerAlreadyLinked)
        return
      }

      if (data.error === 'user_already_linked_in_group') {
        setState('error')
        setErrorMsg(t.invites.userAlreadyLinkedInGroup)
        return
      }

      if (data.error) {
        setState('error')
        setErrorMsg(t.invites.invalidLink)
        return
      }

      setPlayerName(data.player_name ?? '')
      setState('ready')
    }

    checkToken()
  }, [token, t])

  const executeClaim = useCallback(async () => {
    if (!token) return

    setState('claiming')
    const supabase = createClient()
    const { data } = await supabase.rpc('claim_player', { claim_token: token })

    if (data?.error) {
      setState('error')
      if (data.error === 'token_expired') setErrorMsg(t.invites.expiredLink)
      else if (data.error === 'player_already_linked') setErrorMsg(t.invites.playerAlreadyLinked)
      else if (data.error === 'user_already_linked_in_group') {
        setErrorMsg(t.invites.userAlreadyLinkedInGroup)
      } else if (data.error === 'not_authenticated') setErrorMsg(t.invites.invalidLink)
      else setErrorMsg(t.invites.invalidLink)
      return
    }

    if (data?.success) {
      setState('success')
      setGroupId(data.group_id)
    }
  }, [token, t])

  useEffect(() => {
    if (state !== 'ready' || !user || !token || autoClaimAttempted.current) return
    if (
      !shouldResumeAfterAuth(
        token,
        searchParams.get('resume'),
        consumeClaimAfterAuth,
      )
    ) {
      return
    }

    autoClaimAttempted.current = true
    if (searchParams.get('resume') === '1') {
      router.replace(`/claim/${token}`)
    }
    // Auto-claim after returning from Google sign-in. State changes happen
    // inside the async callback, not synchronously in the effect body.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void executeClaim()
  }, [user, state, token, executeClaim, searchParams, router])

  async function handleClaim() {
    if (!user) {
      await startSignIn('google')
      return
    }

    await executeClaim()
  }

  // Guideline 4.8 applies to every place the app offers a sign-in, not
  // only the login screen.
  async function startSignIn(provider: 'google' | 'apple') {
    markClaimAfterAuth(token)
    const next = `/claim/${token}`
    try {
      await (provider === 'apple'
        ? signInWithApple(next)
        : signInWithGoogle(next))
    } catch (err) {
      // Closing the sign-in sheet is not an error worth surfacing.
      if (!isOAuthCancelled(err)) throw err
    }
  }

  if (authLoading || state === 'loading') {
    return (
      <div className="flex items-center justify-center min-h-dvh bg-bg">
        <Loading />
      </div>
    )
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-dvh px-6 bg-bg">
      <div className="w-full max-w-sm">
        <Card>
          <div className="flex flex-col items-center gap-4 py-4">
            <h1 className="text-2xl font-bold text-accent">{t.app.name}</h1>

            {state === 'error' && (
              <>
                <p className="text-negative text-center">{errorMsg}</p>
                <Button variant="secondary" onClick={() => router.push('/groups')}>
                  {t.common.back}
                </Button>
              </>
            )}

            {state === 'ready' && (
              <>
                <h2 className="text-lg font-semibold text-text-primary">
                  {t.invites.claimPlayer}
                </h2>
                {playerName && (
                  <p className="text-xl font-bold text-text-primary">{playerName}</p>
                )}
                <p className="text-sm text-text-secondary text-center">
                  {user
                    ? fill(t.invites.claimConfirm, { name: playerName })
                    : t.invites.claimDescription}
                </p>
                <Button fullWidth size="lg" onClick={handleClaim}>
                  {user ? t.invites.claimButton : t.auth.loginWithGoogle}
                </Button>
                {!user && (
                  <button
                    type="button"
                    onClick={() => startSignIn('apple')}
                    className="flex h-[52px] w-full items-center justify-center
                      gap-3 rounded-xl bg-black text-base font-semibold
                      text-white ring-1 ring-white/15 transition-transform
                      active:scale-[0.98]"
                  >
                    <AppleIcon className="h-5 w-5 text-white" />
                    <span>{t.auth.loginWithApple}</span>
                  </button>
                )}
              </>
            )}

            {state === 'claiming' && (
              <>
                <Loading />
                <p className="text-sm text-text-muted">{t.invites.claimButton}...</p>
              </>
            )}

            {state === 'success' && (
              <>
                <p className="text-positive font-semibold text-center text-lg">
                  {t.invites.claimSuccess}
                </p>
                <Button fullWidth onClick={() => router.push(`/groups/${groupId}`)}>
                  {t.common.back}
                </Button>
              </>
            )}
          </div>
        </Card>
      </div>
    </div>
  )
}
