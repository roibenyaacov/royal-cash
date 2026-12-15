/**
 * The Android Digital Asset Links file, served at
 * `/.well-known/assetlinks.json` through a rewrite in next.config.ts.
 *
 * The Android counterpart of the Apple association file next door
 * (app/api/apple-app-site-association/route.ts): it lets
 * `https://royalcash.app/invite/...` and friends open the installed app
 * instead of Chrome. Android checks it once, at install time.
 *
 * `ANDROID_CERT_SHA256` is a comma-separated list of SHA-256 certificate
 * fingerprints (AA:BB:...). It must hold the **app signing key** from
 * Play Console -> Test and release -> App integrity, because Google re-signs
 * every install with that key, and may also hold the upload key so builds
 * installed straight from CI verify too. Until it is set this responds 404,
 * for the same reason the Apple file does: a wrong file is worse than none.
 */
export const dynamic = 'force-dynamic'

const PACKAGE_NAME = 'app.royalcash'

export function GET() {
  const fingerprints = (process.env.ANDROID_CERT_SHA256 ?? '')
    .split(',')
    .map((f) => f.trim().toUpperCase())
    .filter(Boolean)

  if (fingerprints.length === 0) {
    return new Response('Not configured', { status: 404 })
  }

  const body = [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: PACKAGE_NAME,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ]

  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=3600',
    },
  })
}
