/**
 * The request or its answer was lost on the way, as opposed to the server
 * refusing. Typical of a phone that left the app in the middle.
 *
 * An error the server threw arrives with a `digest`; a lost connection is
 * reported by the browser itself, each in its own words.
 */
export function isConnectionError(err: unknown): boolean {
  if (!(err instanceof Error) || 'digest' in err) return false
  return (
    err instanceof TypeError ||
    err.name === 'AbortError' ||
    /connection closed|failed to fetch|load failed|network|unexpected response/i.test(err.message)
  )
}

const WAIT_LIMIT_MS = 15_000
const SETTLE_MS = 400

/** Resolves once the app is in front and online, or after a while regardless. */
export function whenBack(): Promise<void> {
  const ready = () => document.visibilityState === 'visible' && navigator.onLine !== false
  return new Promise((resolve) => {
    const done = () => {
      if (!ready()) return
      finish()
    }
    const finish = () => {
      clearTimeout(limit)
      document.removeEventListener('visibilitychange', done)
      window.removeEventListener('online', done)
      // A phone that has just woken up says it is online a moment too early.
      setTimeout(resolve, SETTLE_MS)
    }
    const limit = setTimeout(finish, WAIT_LIMIT_MS)
    document.addEventListener('visibilitychange', done)
    window.addEventListener('online', done)
    done()
  })
}

/**
 * Sends once more if the connection was lost. Only for actions that are safe
 * to repeat: the first one may have gone through with just its answer lost.
 */
export async function sendAgainIfLost<T>(send: () => Promise<T>): Promise<T> {
  try {
    return await send()
  } catch (err) {
    if (!isConnectionError(err)) throw err
    await whenBack()
    return send()
  }
}
