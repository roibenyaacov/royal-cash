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
 * to the system browser (SFSafariViewController on iOS, a Chrome Custom Tab
 * on Android), which is also
 * where the user's existing Google session already lives, so most sign-ins
 * never ask for a password at all.
 *
 * ============================================
 * HOW IT GETS BACK
 * ============================================
 * Supabase redirects to `app.royalcash://auth/callback`, a custom URL
 * scheme registered in the app's Info.plist (and, on Android, an intent filter
 * in AndroidManifest.xml). The OS always hands such a URL to the app that
 * owns the scheme, and it arrives here as an `appUrlOpen`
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

/** How long after the sign-in sheet closes a late sign-in return still counts. */
const CALLBACK_GRACE_MS = 1000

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

/**
 * The user closed the sign-in sheet without finishing. Not a failure to
 * report: the screen just goes back to how it was before the tap.
 */
export class OAuthCancelledError extends Error {
  constructor() {
    super('Sign-in was cancelled')
    this.name = 'OAuthCancelledError'
  }
}

export function isOAuthCancelled(err: unknown): boolean {
  return err instanceof Error && err.name === 'OAuthCancelledError'
}

type UrlOpenListener = { remove: () => Promise<void> | void }

let activeListener: UrlOpenListener | null = null
let callbackArrived = false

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

    callbackArrived = true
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
 *
 * In the app it settles only when the sign-in sheet closes. If the user
 * closed it without finishing, it throws OAuthCancelledError so the button
 * that started it stops saying "signing in…" — otherwise the screen sits
 * disabled for good, since no page navigation ever comes to reset it. If
 * sign-in did finish, the web view is already on its way to the callback
 * page, and the promise is left pending so the button stays busy until it
 * gets there.
 */
export async function openOAuthUrl(url: string): Promise<boolean> {
  if (!isNativePlatform()) return false

  let sheetClosed: Promise<void>
  try {
    callbackArrived = false
    await listenForCallback()
    const { Browser } = await import('@capacitor/browser')
    sheetClosed = new Promise<void>((resolve) => {
      void Browser.addListener('browserFinished', () => resolve()).then((handle) => {
        void sheetClosed.then(() => handle.remove())
      })
    })
    await Browser.open({ url, presentationStyle: 'popover' })
  } catch (err) {
    console.error('Native OAuth browser failed, falling back to web view:', err)
    void activeListener?.remove()
    activeListener = null
    return false
  }

  await sheetClosed
  // On Android the Custom Tab can report closing a moment before the app
  // receives the sign-in return: the redirect itself is what hides the tab.
  // Deciding "cancelled" at once would drop the listener and lose the code,
  // so give the return a short while to arrive first.
  if (!callbackArrived) await new Promise((resolve) => setTimeout(resolve, CALLBACK_GRACE_MS))
  if (callbackArrived) return new Promise<boolean>(() => {})

  void activeListener?.remove()
  activeListener = null
  throw new OAuthCancelledError()
}
