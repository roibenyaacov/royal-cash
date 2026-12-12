import { isNativePlatform } from '@/lib/native/platform'

/**
 * Sign-in from inside the native shell.
 *
 * ============================================
 * WHY THE SYSTEM BROWSER AND NOT THE WEB VIEW
 * ============================================
 * Google refuses OAuth inside an embedded web view and answers
 * `disallowed_useragent` instead — a deliberate anti-phishing measure, and
 * not something an app can opt out of. So the authorization step is handed
 * to the system browser (SFSafariViewController on iOS), which is also
 * where the user's existing Google session already lives, so most sign-ins
 * never ask for a password at all.
 *
 * ============================================
 * HOW IT GETS BACK
 * ============================================
 * Supabase redirects to `app.royalcash://auth/callback`, a custom URL
 * scheme registered in the app's Info.plist. iOS always hands such a URL to
 * the app that owns the scheme, and it arrives here as an `appUrlOpen`
 * event.
 *
 * Not a universal link (`https://royalcash.app/auth/callback`): iOS does
 * not reliably open the app for a redirect that happens inside the
 * sign-in sheet. The callback page just loads in the sheet, the session
 * lands in the sheet's cookies, and the app itself stays signed out.
 *
 * At that point the web view is still sitting on whatever page started the
 * sign-in, so nothing in it has seen the authorization code. Rather than
 * exchange the code here, the web view is navigated to the ordinary
 * callback page with the same parameters — exactly what a browser sign-in
 * would have landed on. The web view started the sign-in, so it holds the
 * PKCE verifier, and the Supabase browser client completes the exchange
 * itself through `detectSessionInUrl`, exactly as on the web.
 *
 * Doing it this way keeps one code path for sessions instead of two, and
 * avoids a second, manual `exchangeCodeForSession` racing the automatic
 * one — a code is single-use, and whichever call loses that race fails.
 *
 * The scheme URL must be in Supabase → Authentication → URL Configuration
 * → Redirect URLs, or Supabase falls back to the site URL and the app
 * never hears back.
 */

export const NATIVE_CALLBACK_URL = 'app.royalcash://auth/callback'

const CALLBACK_PATH = '/auth/callback'

/**
 * Turns the URL the app was opened with into the page the web view should
 * load, or null if it is not a sign-in return.
 *
 * Exported for tests.
 */
export function toWebCallbackUrl(openedUrl: string, origin: string): string | null {
  if (openedUrl.startsWith(NATIVE_CALLBACK_URL)) {
    return `${origin}${CALLBACK_PATH}${openedUrl.slice(NATIVE_CALLBACK_URL.length)}`
  }
  // A universal link, should one still arrive that way.
  if (openedUrl.startsWith(`${origin}${CALLBACK_PATH}`)) return openedUrl
  return null
}

type UrlOpenListener = { remove: () => Promise<void> | void }

let activeListener: UrlOpenListener | null = null

async function closeSystemBrowser(): Promise<void> {
  try {
    const { Browser } = await import('@capacitor/browser')
    await Browser.close()
  } catch {
    // Already dismissed by the user, or never opened. Nothing to do.
  }
}

/**
 * Starts listening for the OAuth return before the browser is opened.
 *
 * Registered first on purpose: on a fast network the redirect can arrive
 * before an await on `Browser.open` has resolved.
 */
async function listenForCallback(): Promise<void> {
  if (activeListener) return

  const { App } = await import('@capacitor/app')

  activeListener = await App.addListener('appUrlOpen', ({ url }) => {
    const target = toWebCallbackUrl(url, window.location.origin)
    if (!target) return

    void closeSystemBrowser()

    // Hand the whole URL, query and fragment included, to the web view.
    // The callback page reads it the same way it does in a browser.
    window.location.assign(target)

    void activeListener?.remove()
    activeListener = null
  })
}

/**
 * Opens an OAuth URL the way the current platform requires.
 *
 * Returns false on the web, where the caller should navigate normally.
 */
export async function openOAuthUrl(url: string): Promise<boolean> {
  if (!isNativePlatform()) return false

  try {
    await listenForCallback()
    const { Browser } = await import('@capacitor/browser')
    await Browser.open({ url, presentationStyle: 'popover' })
    return true
  } catch (err) {
    console.error('Native OAuth browser failed, falling back to web view:', err)
    void activeListener?.remove()
    activeListener = null
    return false
  }
}
