import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/proxy'

// '/legal' has to be reachable without an account: App Store Connect
// requires a privacy policy at a URL a reviewer can open cold, and a policy
// behind a login is no policy at all.
const PUBLIC_PATHS = [
  '/login',
  '/auth/callback',
  '/claim',
  '/invite',
  '/game',
  '/legal',
  // A television is never signed in; it only learns what a phone gave it.
  '/tv',
  // Apple fetches this with no session and will not follow a redirect.
  '/.well-known',
  '/api/apple-app-site-association',
  '/api/assetlinks',
]

/** A redirect that keeps a session renewed on this very request. */
function redirectTo(url: URL, from: NextResponse) {
  const redirect = NextResponse.redirect(url)
  from.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie))
  return redirect
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (pathname.startsWith('/auth/callback')) {
    return NextResponse.next({ request })
  }

  // Typed by hand on a television, whose keyboard likes to start with a
  // capital or end with a space. "/TV" used to end up at sign-in.
  if (pathname !== '/tv' && /^\/tv(%20|\/)*$/i.test(pathname)) {
    const url = request.nextUrl.clone()
    url.pathname = '/tv'
    return NextResponse.redirect(url)
  }

  const { response, isAuthenticated } = await updateSession(request)

  // Design previews with made-up data; the page itself 404s in production.
  const isDevPreview =
    process.env.NODE_ENV !== 'production' && pathname.startsWith('/dev-preview')
  const isPublic = isDevPreview || PUBLIC_PATHS.some((p) => pathname.startsWith(p))

  if (!isAuthenticated && !isPublic && pathname !== '/') {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return redirectTo(url, response)
  }

  // The landing page is for people who have not signed in yet.
  if (isAuthenticated && (pathname === '/login' || pathname === '/')) {
    const url = request.nextUrl.clone()
    url.pathname = '/groups'
    return redirectTo(url, response)
  }

  response.headers.set(
    'Cache-Control',
    'private, no-store, no-cache, must-revalidate',
  )

  return response
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|webmanifest)$).*)',
  ],
}
