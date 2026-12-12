// Prints the client secret Supabase needs for Sign in with Apple.
//
// Apple does not hand out a static secret. The secret is a JWT signed with
// the .p8 key from developer.apple.com -> Keys, and Apple refuses any that
// is valid for more than six months. So this has to be run again, and the
// result pasted into Supabase again, before it expires — or Sign in with
// Apple stops working for everyone at once.
//
// Usage:
//   node scripts/apple-client-secret.mjs <path-to-AuthKey_XXXX.p8>
//
// Runs locally and prints to your own terminal: the key never leaves this
// machine. Paste the output into Supabase -> Authentication -> Sign In /
// Providers -> Apple -> Secret Key (for OAuth).

import { createPrivateKey, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'

const TEAM_ID = '39T3ZR3CX5'
const KEY_ID = 'MPMAJ4HK3T'
const CLIENT_ID = 'app.royalcash.web' // The Services ID
const LIFETIME_SECONDS = 180 * 24 * 60 * 60 // Apple's limit is 6 months.

const keyPath = process.argv[2]
if (!keyPath) {
  console.error('Usage: node scripts/apple-client-secret.mjs <path-to-AuthKey.p8>')
  process.exit(1)
}

const b64url = (input) => Buffer.from(input).toString('base64url')

const now = Math.floor(Date.now() / 1000)
const header = { alg: 'ES256', kid: KEY_ID, typ: 'JWT' }
const payload = {
  iss: TEAM_ID,
  iat: now,
  exp: now + LIFETIME_SECONDS,
  aud: 'https://appleid.apple.com',
  sub: CLIENT_ID,
}

const signingInput = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`
const key = createPrivateKey(readFileSync(keyPath, 'utf8'))
// JWT's ES256 wants the raw r||s signature, not Node's default DER.
const signature = sign('sha256', Buffer.from(signingInput), { key, dsaEncoding: 'ieee-p1363' })

console.log(`${signingInput}.${signature.toString('base64url')}`)
console.error(
  `\nValid until ${new Date((now + LIFETIME_SECONDS) * 1000).toISOString().slice(0, 10)}. ` +
    'Generate a new one before then.',
)
