'use client'

import Link from 'next/link'
import { useLocale } from '@/lib/i18n/locale-context'

/** Shown instead of the preflop table to someone sitting in a live game. */
export function PreflopLocked({ href }: { href: string }) {
  const { t } = useLocale()
  return (
    <div className="flex flex-col items-center gap-5 py-20 text-center">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-14 w-14 text-accent"
        aria-hidden
      >
        <rect x="5" y="11" width="14" height="9" rx="2" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
      <p className="text-lg font-semibold text-text-primary">{t.tools.preflopLocked}</p>
      <Link
        href={href}
        className="inline-flex min-h-[48px] items-center justify-center rounded-[var(--radius-button)] bg-accent px-6 text-base font-semibold text-black active:brightness-90"
      >
        {t.tools.preflopBackToTable}
      </Link>
    </div>
  )
}
