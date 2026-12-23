'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useLocale } from '@/lib/i18n/locale-context'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Loading } from '@/components/ui/loading'
import { PlayerAvatar } from '@/components/games/player-avatar'
import { useAuth } from '@/hooks/use-auth'
import { isOAuthCancelled } from '@/lib/native/oauth-bridge'
import { isAppleMobileBrowser, isNativePlatform } from '@/lib/native/platform'
import { AppleIcon } from '@/components/ui/apple-icon'
import { createClient } from '@/lib/supabase/client'
import { APP_STORE_URL } from '@/lib/app-store'
import {
  consumeGroupInviteAfterAuth,
  markGroupInviteAfterAuth,
  shouldResumeAfterAuth,
} from '@/lib/auth/redirect-flags'
import { joinGroupAction, type UnclaimedPlayer } from '@/app/actions/invites'
import { linkPlayerToSelfAction } from '@/app/actions/players'

type InviteState = 'loading' | 'ready' | 'joining' | 'pick' | 'success' | 'error'

type InviteInfo = {
  groupName: string
  inviterName: string | null
  memberCount: number
}

function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in vars ? String(vars[key]) : `{${key}}`,
  )
}

const noSubscribe = () => () => {}

function GoldLink({ href, onClick, children }: {
  href: string
  onClick?: () => void
  children: React.ReactNode
}) {
  return (
    <a
      href={href}
      onClick={onClick}
      target="_blank"
      rel="noopener noreferrer"
      className="flex h-[52px] w-full items-center justify-center gap-2.5 rounded-xl
        text-base font-bold text-black transition-opacity active:opacity-85"
      style={{ background: 'linear-gradient(135deg, #c9a84c 0%, #e8c96a 50%, #c9a84c 100%)' }}
    >
      <AppleIcon className="h-5 w-5 text-black" />
      <span>{children}</span>
    </a>
  )
}

export default function GroupInvitePage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { t } = useLocale()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user, loading: authLoading, signInWithGoogle, signInWithApple } = useAuth()
  const [state, setState] = useState<InviteState>('loading')
  const [errorMsg, setErrorMsg] = useState('')
  const [pickError, setPickError] = useState('')
  const [groupId, setGroupId] = useState('')
  const [token, setToken] = useState('')
  const [info, setInfo] = useState<InviteInfo | null>(null)
  const [unclaimed, setUnclaimed] = useState<UnclaimedPlayer[]>([])
  const [picking, setPicking] = useState<string | null>(null)
  const autoJoinAttempted = useRef(false)

  // An iPhone without the app gets "Get the app" first; inside the app, or
  // anywhere else, joining right here is the whole story.
  const appleBrowser = useSyncExternalStore(noSubscribe, isAppleMobileBrowser, () => false)
  const inApp = useSyncExternalStore(noSubscribe, isNativePlatform, () => false)

  useEffect(() => {
    params.then((p) => setToken(p.token))
  }, [params])

  // Say which group, and catch a dead link, before anyone signs in for it.
  useEffect(() => {
    if (!token) return
    let cancelled = false

    async function checkToken() {
      const supabase = createClient()
      const { data, error } = await supabase.rpc('get_group_invite_info', {
        invite_token: token,
      })
      if (cancelled) return

      if (error) {
        // The page still works without the details (e.g. before migration
        // 038 is applied): joining reports a bad link on its own.
        setState('ready')
        return
      }
      if (!data?.success) {
        setState('error')
        setErrorMsg(data?.error === 'token_expired' ? t.invites.expiredLink : t.invites.invalidLink)
        return
      }
      setInfo({
        groupName: data.group_name,
        inviterName: data.inviter_name ?? null,
        memberCount: Number(data.member_count) || 0,
      })
      setState('ready')
    }

    void checkToken()
    return () => {
      cancelled = true
    }
  }, [token, t])

  const finish = useCallback(
    (id: string) => {
      // Inside the app the group is the point; on the web, the next step is
      // the app, so stop on a screen that says so.
      if (inApp) router.push(`/groups/${id}`)
      else setState('success')
    },
    [inApp, router],
  )

  const performJoin = useCallback(async () => {
    if (!token) return

    setState('joining')
    const result = await joinGroupAction(token)

    if (!result.success) {
      setState('error')
      if (result.error === 'token_expired') setErrorMsg(t.invites.expiredLink)
      else setErrorMsg(t.invites.invalidLink)
      return
    }

    setGroupId(result.groupId)

    if (result.alreadyMember) {
      router.push(`/groups/${result.groupId}`)
      return
    }

    if (result.unclaimedPlayers.length > 0) {
      setUnclaimed(result.unclaimedPlayers)
      setState('pick')
      return
    }

    finish(result.groupId)
  }, [token, router, finish, t])

  const pickPlayer = async (playerId: string) => {
    if (picking) return
    setPicking(playerId)
    setPickError('')
    try {
      const result = await linkPlayerToSelfAction(playerId)
      if (!result.success) {
        setPickError(
          result.error === 'player_already_linked'
            ? t.invites.playerAlreadyLinked
            : result.error === 'user_already_linked_in_group'
              ? t.invites.userAlreadyLinkedInGroup
              : t.common.error,
        )
        return
      }
      finish(groupId)
    } catch {
      setPickError(t.common.error)
    } finally {
      setPicking(null)
    }
  }

  useEffect(() => {
    if (state !== 'ready' || !user || !token || autoJoinAttempted.current) return
    if (
      !shouldResumeAfterAuth(
        token,
        searchParams.get('resume'),
        consumeGroupInviteAfterAuth,
      )
    ) {
      return
    }

    autoJoinAttempted.current = true
    if (searchParams.get('resume') === '1') {
      router.replace(`/invite/group/${token}`)
    }
    // Auto-join after returning from Google sign-in. State changes happen
    // inside the async callback, not synchronously in the effect body.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void performJoin()
  }, [user, state, token, performJoin, searchParams, router])

  const handleJoin = async () => {
    if (!user) {
      await startSignIn('google')
      return
    }

    await performJoin()
  }

  // Guideline 4.8 applies to every place the app offers a sign-in, not
  // only the login screen.
  const startSignIn = async (provider: 'google' | 'apple') => {
    markGroupInviteAfterAuth(token)
    const next = `/invite/group/${token}`
    try {
      await (provider === 'apple'
        ? signInWithApple(next)
        : signInWithGoogle(next))
    } catch (err) {
      // Closing the sign-in sheet is not an error worth surfacing.
      if (!isOAuthCancelled(err)) throw err
    }
  }

  // The App Store does not carry this link through the install, so the app
  // opens on an empty screen. Put the link on the clipboard on the way out:
  // the empty groups screen offers to paste it (components/groups/paste-invite.tsx).
  const copyInviteForLater = () => {
    void navigator.clipboard?.writeText(window.location.href).catch(() => {})
  }

  if (authLoading || state === 'loading') {
    return (
      <div className="flex items-center justify-center min-h-dvh bg-bg">
        <Loading />
      </div>
    )
  }

  const showGetApp = appleBrowser && !user

  return (
    <div className="flex flex-col items-center justify-center min-h-dvh px-6 py-10 bg-bg">
      <div className="w-full max-w-sm">
        <Card>
          <div className="flex flex-col items-center gap-4 py-4">
            <h1 className="text-2xl font-bold text-accent">{t.app.name}</h1>

            {state === 'error' && (
              <>
                <p className="text-negative text-center">{errorMsg}</p>
                <Button variant="secondary" onClick={() => router.push('/login')}>
                  {t.common.back}
                </Button>
              </>
            )}

            {state === 'ready' && (
              <>
                {info ? (
                  <div className="flex flex-col items-center gap-1 text-center">
                    <p className="text-sm text-text-secondary">
                      {info.inviterName
                        ? fill(t.invites.invitedBy, { name: info.inviterName })
                        : t.invites.invitedTo}
                    </p>
                    <h2 className="text-2xl font-bold text-text-primary break-words">
                      {info.groupName}
                    </h2>
                    {info.memberCount > 0 && (
                      <p className="text-xs text-text-muted">
                        {fill(t.invites.memberCount, { count: info.memberCount })}
                      </p>
                    )}
                  </div>
                ) : (
                  <h2 className="text-lg font-semibold text-text-primary">
                    {t.invites.joinGroup}
                  </h2>
                )}

                {showGetApp && (
                  <>
                    <GoldLink href={APP_STORE_URL} onClick={copyInviteForLater}>
                      {t.invites.getTheApp}
                    </GoldLink>
                    <p className="text-xs text-text-muted text-center leading-relaxed">
                      {t.invites.getTheAppHint}
                    </p>
                    <div className="flex w-full items-center gap-3 pt-1">
                      <span className="h-px flex-1 bg-border" />
                      <span className="text-xs text-text-muted">{t.invites.orJoinOnWeb}</span>
                      <span className="h-px flex-1 bg-border" />
                    </div>
                  </>
                )}

                {!showGetApp && !user && (
                  <p className="text-sm text-text-secondary text-center">
                    {t.invites.joinDescription}
                  </p>
                )}

                <Button
                  fullWidth
                  size="lg"
                  variant={showGetApp ? 'secondary' : 'primary'}
                  onClick={handleJoin}
                >
                  {user ? t.invites.joinButton : t.auth.loginWithGoogle}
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

            {state === 'joining' && <Loading />}

            {state === 'pick' && (
              <>
                <div className="flex flex-col items-center gap-1.5 text-center">
                  <h2 className="text-xl font-bold text-text-primary">{t.invites.whoAreYou}</h2>
                  <p className="text-sm text-text-secondary leading-relaxed">
                    {t.invites.whoAreYouDesc}
                  </p>
                </div>
                <ul className="flex w-full flex-col gap-2 max-h-[50dvh] overflow-y-auto">
                  {unclaimed.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        disabled={!!picking}
                        onClick={() => pickPlayer(p.id)}
                        className="flex w-full items-center gap-3 rounded-xl border border-border
                          bg-surface-elevated px-3 py-2.5 text-start transition-colors
                          active:bg-surface disabled:opacity-60"
                      >
                        <PlayerAvatar
                          playerId={p.id}
                          imageUrl={p.avatar_url}
                          name={p.display_name}
                          size={36}
                        />
                        <span className="flex-1 truncate font-semibold text-text-primary">
                          {p.display_name}
                        </span>
                        {picking === p.id && <Loading />}
                      </button>
                    </li>
                  ))}
                </ul>
                {pickError && <p className="text-sm text-negative text-center">{pickError}</p>}
                <Button
                  fullWidth
                  variant="secondary"
                  disabled={!!picking}
                  onClick={() => finish(groupId)}
                >
                  {t.invites.imNew}
                </Button>
              </>
            )}

            {state === 'success' && (
              <>
                <p className="text-positive font-semibold text-center text-lg">
                  {info
                    ? fill(t.invites.joinedGroup, { groupName: info.groupName })
                    : t.invites.joinSuccess}
                </p>
                {appleBrowser ? (
                  <>
                    <GoldLink href={APP_STORE_URL}>{t.invites.getTheApp}</GoldLink>
                    <p className="text-xs text-text-muted text-center leading-relaxed">
                      {t.invites.sameAccountHint}
                    </p>
                    <Button
                      fullWidth
                      variant="secondary"
                      onClick={() => router.push(`/groups/${groupId}`)}
                    >
                      {t.invites.continueOnWeb}
                    </Button>
                  </>
                ) : (
                  <Button fullWidth onClick={() => router.push(`/groups/${groupId}`)}>
                    {t.invites.goToGroup}
                  </Button>
                )}
              </>
            )}
          </div>
        </Card>
      </div>
    </div>
  )
}
