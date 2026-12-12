import { describe, expect, it } from 'vitest'
import { toWebCallbackUrl } from './oauth-bridge'

const ORIGIN = 'https://royalcash.app'

describe('toWebCallbackUrl', () => {
  it('maps the app scheme return onto the web callback page, query intact', () => {
    expect(
      toWebCallbackUrl('app.royalcash://auth/callback?code=abc&next=%2Fgroups', ORIGIN),
    ).toBe('https://royalcash.app/auth/callback?code=abc&next=%2Fgroups')
  })

  it('keeps an error fragment', () => {
    expect(toWebCallbackUrl('app.royalcash://auth/callback#error=access_denied', ORIGIN)).toBe(
      'https://royalcash.app/auth/callback#error=access_denied',
    )
  })

  it('passes a universal-link return through unchanged', () => {
    const url = 'https://royalcash.app/auth/callback?code=abc'
    expect(toWebCallbackUrl(url, ORIGIN)).toBe(url)
  })

  it('ignores anything that is not a sign-in return', () => {
    expect(toWebCallbackUrl('https://royalcash.app/invite/ABC', ORIGIN)).toBeNull()
    expect(toWebCallbackUrl('app.royalcash://somewhere-else', ORIGIN)).toBeNull()
    expect(toWebCallbackUrl('https://evil.example/auth/callback?code=x', ORIGIN)).toBeNull()
  })
})
