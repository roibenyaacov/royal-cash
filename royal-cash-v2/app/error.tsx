'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Loading } from '@/components/ui/loading'
import { useLocale } from '@/lib/i18n/locale-context'
import { whenBack } from '@/lib/net/connection'

// Leaving the app cuts off whatever was still arriving, and coming back to
// half a page ends up here. Loading it again is all it takes, so that is
// done without asking. Counted outside the component, which is made anew for
// each error, so a page that is really broken still says so.
const MAX_AUTO = 2
const AUTO_WINDOW_MS = 30_000
let auto: number[] = []

export default function GlobalError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string }
  unstable_retry: () => void
}) {
  const { t } = useLocale()
  const [recovering, setRecovering] = useState(true)

  useEffect(() => {
    console.error('Screen failed:', error)
    let cancelled = false
    const now = Date.now()
    auto = auto.filter((at) => now - at < AUTO_WINDOW_MS)
    const again = auto.length < MAX_AUTO
    void (again ? whenBack() : Promise.resolve()).then(() => {
      if (cancelled) return
      if (!again) return setRecovering(false)
      auto.push(Date.now())
      unstable_retry()
    })
    // Still here after a while: let the person decide.
    const giveUp = setTimeout(() => setRecovering(false), 10_000)
    return () => {
      cancelled = true
      clearTimeout(giveUp)
    }
    // Once per error; unstable_retry is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error])

  if (recovering) {
    return (
      <div className="flex flex-col items-center justify-center min-h-dvh px-6 bg-bg">
        <Loading message={t.common.loading} />
      </div>
    )
  }

  // Never render the raw error.message — it can leak internal details
  // (file paths, query text, stack hints). The Next.js digest is enough
  // to correlate user reports with server logs.
  return (
    <div className="flex flex-col items-center justify-center min-h-dvh px-6 bg-bg">
      <div className="flex flex-col items-center gap-4 max-w-sm w-full">
        <h1 className="text-xl font-bold text-text-primary">{t.common.error}</h1>
        <p className="text-text-secondary text-center text-sm">
          {t.common.somethingWentWrong}
        </p>
        {error.digest && (
          <p className="text-text-muted text-[10px] font-mono" dir="ltr">
            {error.digest}
          </p>
        )}
        {/* A full load: `reset` alone renders the same broken page again. */}
        <Button onClick={() => window.location.reload()}>{t.common.tryAgain}</Button>
      </div>
    </div>
  )
}
