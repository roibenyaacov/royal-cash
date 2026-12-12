import { describe, expect, it } from 'vitest'
import { deepLinkPath } from './deep-link'

describe('deepLinkPath', () => {
  it('opens an invite at its path, query intact', () => {
    expect(deepLinkPath('https://royalcash.app/invite/05ECD765/?by=social')).toBe(
      '/invite/05ECD765/?by=social',
    )
    expect(deepLinkPath('https://www.royalcash.app/claim/abc')).toBe('/claim/abc')
  })

  it('leaves sign-in returns to the OAuth bridge', () => {
    expect(deepLinkPath('https://royalcash.app/auth/callback?code=x')).toBeNull()
    expect(deepLinkPath('app.royalcash://auth/callback?code=x')).toBeNull()
  })

  it('ignores other sites and junk', () => {
    expect(deepLinkPath('https://evil.example/invite/x')).toBeNull()
    expect(deepLinkPath('http://royalcash.app/invite/x')).toBeNull()
    expect(deepLinkPath('not a url')).toBeNull()
  })
})
