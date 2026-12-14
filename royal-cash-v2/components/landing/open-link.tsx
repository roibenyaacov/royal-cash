'use client'

import { useSyncExternalStore, type ReactNode } from 'react'
import Link from 'next/link'
import { APP_STORE_LIVE, APP_STORE_URL } from './copy'

/** iPhone, iPod, or an iPad (which reports itself as a Mac with touch). */
function isIOS() {
  const ua = navigator.userAgent
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
}

const noSubscribe = () => () => {}

/**
 * "Open a table": on an iPhone or iPad it goes to the App Store, where the
 * app is; anywhere else it goes to the web app, which is the app there.
 * The server renders the web link, and iOS swaps it in after hydration.
 */
export function OpenLink({ className, children }: { className: string; children: ReactNode }) {
  const ios = useSyncExternalStore(noSubscribe, isIOS, () => false)

  if (APP_STORE_LIVE && ios) {
    return (
      <a href={APP_STORE_URL} className={className} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    )
  }
  return (
    <Link href="/login" className={className}>
      {children}
    </Link>
  )
}
