/**
 * Links that open the app from outside it.
 *
 * Tapping `https://royalcash.app/invite/...` in WhatsApp hands the URL to
 * the installed app (a universal link: see the association file in
 * `app/api/apple-app-site-association/route.ts`). iOS only brings the app
 * forward; going to the page is the app's job, and without it an invite
 * opens the app on whatever screen it was last left on.
 *
 * Sign-in returns are not handled here: `oauth-bridge.ts` owns those.
 */

const APP_HOSTS = new Set(['royalcash.app', 'www.royalcash.app'])

/**
 * The in-app path to open for a URL the app was launched with, or null if
 * the URL is not one of ours or is a sign-in return.
 */
export function deepLinkPath(openedUrl: string): string | null {
  let url: URL
  try {
    url = new URL(openedUrl)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || !APP_HOSTS.has(url.hostname)) return null
  if (url.pathname.startsWith('/auth/callback')) return null
  return `${url.pathname}${url.search}${url.hash}`
}
