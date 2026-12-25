import { describe, expect, it, vi } from 'vitest'
import { isConnectionError, sendAgainIfLost } from './connection'

describe('isConnectionError', () => {
  it('knows how each browser says the connection was lost', () => {
    expect(isConnectionError(new TypeError('Load failed'))).toBe(true)
    expect(isConnectionError(new TypeError('Failed to fetch'))).toBe(true)
    expect(isConnectionError(new Error('Connection closed.'))).toBe(true)
  })

  it('leaves alone what the server refused', () => {
    expect(isConnectionError(Object.assign(new Error('network rule'), { digest: '1' }))).toBe(false)
    expect(isConnectionError(new Error('Game is not active'))).toBe(false)
    expect(isConnectionError('Load failed')).toBe(false)
  })
})

describe('sendAgainIfLost', () => {
  it('does not repeat an action the server refused', async () => {
    const send = vi.fn().mockRejectedValue(new Error('Game is not active'))
    await expect(sendAgainIfLost(send)).rejects.toThrow('Game is not active')
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('returns the answer without repeating when it worked', async () => {
    const send = vi.fn().mockResolvedValue(7)
    await expect(sendAgainIfLost(send)).resolves.toBe(7)
    expect(send).toHaveBeenCalledTimes(1)
  })
})
