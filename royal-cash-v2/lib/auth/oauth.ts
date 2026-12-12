import type { SupabaseClient } from '@supabase/supabase-js'
import { ensureAuthorizeApiKey } from '@/lib/supabase/config'
import { NATIVE_CALLBACK_URL, openOAuthUrl } from '@/lib/native/oauth-bridge'
import { isNativePlatform } from '@/lib/native/platform'

/**
 * The sign-in providers the app offers.
 *
 * Apple is not a nicety: App Store review guideline 4.8 requires an app
 * that offers a third-party login to also offer an equivalent one that
 * does not share data with that third party, and Sign in with Apple is
 * the option that satisfies it. Google alone is an automatic rejection.
 */
export type OAuthProvider = 'google' | 'apple'

function buildOAuthRedirectTo(nextPath?: string): string {
  // Inside the iOS shell the provider must send the user back to the app,
  // not to a web page in the sign-in sheet: see oauth-bridge.ts.
  const base = isNativePlatform()
    ? NATIVE_CALLBACK_URL
    : `${window.location.origin}/auth/callback`
  if (nextPath) {
    return `${base}?next=${encodeURIComponent(nextPath)}`
  }
  return base
}

export async function startOAuth(
  supabase: SupabaseClient,
  provider: OAuthProvider,
  nextPath?: string,
): Promise<void> {
  const redirectTo = buildOAuthRedirectTo(nextPath)

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo,
      skipBrowserRedirect: true,
    },
  })

  if (error) throw error
  if (!data.url) throw new Error(`No OAuth URL returned for ${provider}`)

  const authorizeUrl = ensureAuthorizeApiKey(data.url)

  // Inside the native shell this goes to the system browser, because
  // Google will not authenticate in an embedded web view. On the web, and
  // if the native path fails for any reason, navigate as before.
  if (await openOAuthUrl(authorizeUrl)) return

  window.location.assign(authorizeUrl)
}
