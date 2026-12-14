import { describe, expect, it } from 'vitest'
import { deepLinkPath, invitePathFromText } from './deep-link'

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

describe('invitePathFromText', () => {
  it('finds the invite inside a pasted WhatsApp message', () => {
    expect(
      invitePathFromText('הצטרף לחבורה שישי ב-Royal Cash:\nhttps://royalcash.app/invite/group/AbC123'),
    ).toBe('/invite/group/AbC123')
  })

  it('accepts a bare address and trailing punctuation', () => {
    expect(invitePathFromText('royalcash.app/claim/xyz.')).toBe('/claim/xyz')
    expect(invitePathFromText('see www.royalcash.app/game/t0k3n!')).toBe('/game/t0k3n')
  })

  it('ignores links that are not invites, and other sites', () => {
    expect(invitePathFromText('https://royalcash.app/groups')).toBeNull()
    expect(invitePathFromText('https://evil.example/invite/group/x')).toBeNull()
    expect(invitePathFromText('https://royalcash.app.evil.example/invite/group/x')).toBeNull()
    expect(invitePathFromText('just some text')).toBeNull()
  })
})
