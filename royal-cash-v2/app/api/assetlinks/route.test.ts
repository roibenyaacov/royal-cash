import { describe, it, expect, afterEach } from 'vitest'
import { GET } from './route'

const ORIGINAL = process.env.ANDROID_CERT_SHA256

afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.ANDROID_CERT_SHA256
  else process.env.ANDROID_CERT_SHA256 = ORIGINAL
})

describe('assetlinks.json', () => {
  it('404s until a signing certificate is configured', () => {
    delete process.env.ANDROID_CERT_SHA256
    expect(GET().status).toBe(404)
  })

  it('lists every configured fingerprint for the app package', async () => {
    process.env.ANDROID_CERT_SHA256 = 'aa:bb:cc , DD:EE:FF'
    const res = GET()

    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('application/json')

    const [statement] = await res.json()
    expect(statement.relation).toEqual(['delegate_permission/common.handle_all_urls'])
    expect(statement.target.package_name).toBe('app.royalcash')
    expect(statement.target.sha256_cert_fingerprints).toEqual(['AA:BB:CC', 'DD:EE:FF'])
  })
})
