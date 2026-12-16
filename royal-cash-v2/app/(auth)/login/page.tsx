'use client'

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import { GoogleIcon } from '@/components/ui/google-icon'
import { AppleIcon } from '@/components/ui/apple-icon'
import { useAuth } from '@/hooks/use-auth'
import { isOAuthCancelled } from '@/lib/native/oauth-bridge'
import { useLocale } from '@/lib/i18n/locale-context'
import { hasSupabasePublicConfig } from '@/lib/supabase/config'
import { ContactLink } from '@/components/layout/contact-link'
import { LegalLinks } from '@/components/legal/legal-links'

function LockIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-4 h-4"
      aria-hidden
    >
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

export default function LoginPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user, loading: authLoading, signInWithGoogle, signInWithApple } = useAuth()
  const { t } = useLocale()
  const [loading, setLoading] = useState(false)
  const [submitError, setSubmitError] = useState('')

  // Derive the error message directly from the URL — no effect needed.
  const error = submitError || (
    searchParams.get('error') === 'auth' ? t.auth.loginFailed : ''
  )

  useEffect(() => {
    if (!authLoading && user) {
      router.replace('/groups')
    }
  }, [authLoading, user, router])

  async function startSignIn(provider: 'google' | 'apple') {
    setSubmitError('')
    if (!hasSupabasePublicConfig()) {
      setSubmitError(t.auth.loginConfigError)
      return
    }

    setLoading(true)
    try {
      await (provider === 'apple' ? signInWithApple() : signInWithGoogle())
    } catch (err) {
      setLoading(false)
      // Closing the sign-in sheet just puts the screen back as it was.
      if (isOAuthCancelled(err)) return
      console.error(`${provider} sign-in failed:`, err)
      setSubmitError(t.auth.loginFailed)
    }
  }

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-[#0c0c0e]">
      <div className="pointer-events-none fixed inset-0 z-0">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,#1a1a1c_0%,#0c0c0e_100%)]" />
        <div className="absolute top-[8%] left-1/2 h-[42%] w-[72%] -translate-x-1/2 rounded-full bg-accent/5 blur-[120px]" />
      </div>

      <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-6 py-10">
        <div className="mb-10 flex w-full flex-col items-center sm:mb-14">
          <div className="mb-6 drop-shadow-[0_0_24px_rgba(201,168,76,0.18)] sm:mb-8">
            <Image
              src="/logo.png"
              alt="Royal Cash"
              width={280}
              height={280}
              className="h-40 w-40 object-contain sm:h-48 sm:w-48"
              priority
            />
          </div>
          <div className="space-y-2 text-center">
            <h1 className="text-[28px] font-bold leading-tight tracking-tight text-accent sm:text-[32px]">
              Royal Cash
            </h1>
            <p className="text-[17px] font-light text-text-primary/90 sm:text-lg">
              {t.auth.tagline}
            </p>
          </div>
        </div>

        <div className="w-full rounded-2xl border border-accent/10 bg-surface/60 p-7 shadow-2xl backdrop-blur-md sm:p-8">
          {error ? (
            <p className="mb-4 text-center text-sm text-negative">{error}</p>
          ) : null}
          <button
            type="button"
            onClick={() => startSignIn('google')}
            disabled={loading}
            className="flex h-[60px] w-full items-center justify-center gap-3 rounded-xl bg-gradient-to-br from-[#f2ca50] via-[#d4af37] to-[#b8860b] text-lg font-bold text-black shadow-[0_4px_15px_rgba(212,175,55,0.22)] transition-transform active:scale-[0.98] disabled:opacity-60"
          >
            <GoogleIcon className="h-5 w-5 text-black" />
            <span>{loading ? t.auth.loggingIn : t.auth.loginWithGoogle}</span>
          </button>

          {/* Guideline 4.8: offering Google alone is a rejection. Apple's
              own styling rules apply to this button — black fill, their
              glyph, their wording. */}
          <button
            type="button"
            onClick={() => startSignIn('apple')}
            disabled={loading}
            className="mt-3 flex h-[60px] w-full items-center justify-center gap-3 rounded-xl bg-black text-lg font-semibold text-white ring-1 ring-white/15 transition-transform active:scale-[0.98] disabled:opacity-60"
          >
            <AppleIcon className="h-5 w-5 text-white" />
            <span>{t.auth.loginWithApple}</span>
          </button>
        </div>

        {/* For accounts we create by hand, chiefly store reviewers, who
            may not sign in with their own Google or Apple account. */}
        <Link
          href="/login/email"
          className="mt-5 text-xs text-text-muted/70 underline-offset-4 hover:underline"
        >
          {t.auth.emailLoginLink}
        </Link>
      </main>

      <footer className="relative z-10 flex flex-col items-center gap-4 pb-8">
        <div className="flex flex-col items-center gap-3 opacity-40">
          <div className="flex items-center gap-2 text-text-muted">
            <LockIcon />
            <span className="text-[11px] font-medium uppercase tracking-[0.2em]">
              Secure
            </span>
          </div>
          <div className="h-px w-12 bg-accent/20" />
        </div>
        <ContactLink />
        <LegalLinks />
      </footer>
    </div>
  )
}
