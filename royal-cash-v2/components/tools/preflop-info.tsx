'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocale } from '@/lib/i18n/locale-context'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Toggle } from '@/components/ui/toggle'
import { HeaderIconButton } from '@/components/ui/header-icon-button'

/** The switch to the full chart, what the answers assume, and the link GTO MAX asks for in return for its charts. */
export function PreflopInfo({
  chart,
  onChart,
}: {
  chart: boolean
  onChart: (on: boolean) => void
}) {
  const { t } = useLocale()
  const [open, setOpen] = useState(false)

  return (
    <>
      <HeaderIconButton label={t.tools.preflopAbout} onClick={() => setOpen(true)}>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          className="h-[18px] w-[18px]"
          aria-hidden
        >
          <path d="M12 11v7M12 6.5v.01" />
        </svg>
      </HeaderIconButton>
      {/* The header's blur would trap a fixed sheet inside it. */}
      {open &&
        createPortal(
          <BottomSheet open onClose={() => setOpen(false)} title={t.tools.preflopAbout}>
            <div className="flex flex-col gap-3 text-base text-text-secondary">
              <Toggle checked={chart} onChange={onChart} label={t.tools.preflopShowChart} />
              {chart && <p>{t.tools.preflopChartHint}</p>}
              <p>{t.tools.preflopAssumes}</p>
              <p>{t.tools.preflopBigBlind}</p>
              <p>{t.tools.preflopCloseMeans}</p>
              <p>
                {t.tools.preflopSource}{' '}
                <a
                  href="https://gtomax.ai/free-poker-rta-charts/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  GTO MAX
                </a>
              </p>
            </div>
          </BottomSheet>,
          document.body,
        )}
    </>
  )
}
