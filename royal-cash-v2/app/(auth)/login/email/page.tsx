'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { useLocale } from '@/lib/i18n/locale-context'
import { hasSupabasePublicConfig } from '@/lib/supabase/config'

/**
 * Email and password sign-in, for accounts made by hand in Supabase.
 *
 * Everyone signs up with Google or Apple. This exists because Google Play
 * and App Store reviewers may not use their own accounts or create new
 * ones, so they need a ready-made login. There is no sign-up form here:
 * the only way to get a password account is for us to create it.
 */
export default function EmailLoginPage() {
  const { t } = useLocale()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (!hasSupabasePublicConfig()) {
      setError(t.auth.loginConfigError)
      return
    }

    setLoading(true)
    const supabase = createClient()
    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })

    if (signInError || !data.user) {
      setLoading(false)
      setError(t.auth.emailLoginWrong)
      return
    }

    // The OAuth callback makes the profile row; this path skips it, so make
    // one here. ignoreDuplicates keeps a name the user has since changed.
    const { error: profileError } = await supabase.from('profiles').upsert(
      {
        id: data.user.id,
        email: data.user.email,
        full_name: data.user.user_metadata?.full_name ?? data.user.email,
      },
      { onConflict: 'id', ignoreDuplicates: true },
    )
    if (profileError) {
      console.warn('[login/email] profile upsert failed:', profileError.message)
    }

    window.location.replace('/groups')
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#0c0c0e] px-6 py-10">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md rounded-2xl border border-accent/10 bg-surface/60 p-7 shadow-2xl sm:p-8"
      >
        <h1 className="mb-2 text-center text-2xl font-bold text-accent">
          {t.auth.emailLoginTitle}
        </h1>
        <p className="mb-6 text-center text-sm text-text-muted">
          {t.auth.emailLoginHint}
        </p>

        <label className="mb-4 block">
          <span className="mb-1 block text-sm text-text-primary/90">{t.auth.email}</span>
          <input
            type="email"
            autoComplete="username"
            dir="ltr"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-12 w-full rounded-xl border border-white/10 bg-black/40 px-4 text-text-primary outline-none focus:border-accent/60"
          />
        </label>

        <label className="mb-6 block">
          <span className="mb-1 block text-sm text-text-primary/90">{t.auth.password}</span>
          <input
            type="password"
            autoComplete="current-password"
            dir="ltr"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-12 w-full rounded-xl border border-white/10 bg-black/40 px-4 text-text-primary outline-none focus:border-accent/60"
          />
        </label>

        {error ? <p className="mb-4 text-center text-sm text-negative">{error}</p> : null}

        <button
          type="submit"
          disabled={loading}
          className="flex h-[52px] w-full items-center justify-center rounded-xl bg-gradient-to-br from-[#f2ca50] via-[#d4af37] to-[#b8860b] text-lg font-bold text-black transition-transform active:scale-[0.98] disabled:opacity-60"
        >
          {loading ? t.auth.loggingIn : t.auth.emailLoginSubmit}
        </button>

        <Link
          href="/login"
          className="mt-5 block text-center text-sm text-text-muted underline-offset-4 hover:underline"
        >
          {t.auth.backToLogin}
        </Link>
      </form>
    </div>
  )
}
