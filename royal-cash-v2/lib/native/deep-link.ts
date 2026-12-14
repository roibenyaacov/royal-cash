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

/** Shared links a person can be handed: a group invite, a player claim, a game view. */
const SHARED_LINK_PREFIXES = ['/invite/', '/claim/', '/game/']

/**
 * The in-app path of the first Royal Cash invite, claim or game link found
 * in pasted text, or null.
 *
 * For a person who installed the app from an invite: the App Store does not
 * carry the link through the install, so the app opens on an empty groups
 * screen. They paste what they were sent instead, which is usually the
 * whole WhatsApp message ("Join group X on Royal Cash:\nhttps://...") and
 * sometimes the bare address without https.
 */
export function invitePathFromText(text: string): string | null {
  const candidates = text.match(/(?:https?:\/\/)?(?:www\.)?royalcash\.app\/[^\s<>"']+/gi) ?? []
  for (const raw of candidates) {
    const url = `https://${raw.replace(/^https?:\/\//i, '').replace(/[).,!?:;'"]+$/, '')}`
    const path = deepLinkPath(url)
    if (path && SHARED_LINK_PREFIXES.some((p) => path.startsWith(p))) return path
  }
  return null
}
