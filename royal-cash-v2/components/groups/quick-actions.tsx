'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale } from '@/lib/i18n/locale-context'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { IosListGroup, IosListRow } from '@/components/ui/ios-list'

export type QuickActionGroup = {
  id: string
  name: string
  playerCount: number
  lastGameDate: string | null
}

const GOLD = 'linear-gradient(135deg, #c9a84c 0%, #e8c96a 50%, #c9a84c 100%)'

// "Open a cash table" straight from home. With one group it goes to that
// group's table setup; with several it first asks which, most recently played
// first. A group with fewer than two players can't open a table, so picking it
// lands on the group page, where players are added.
export function QuickActions({ groups }: { groups: QuickActionGroup[] }) {
  const router = useRouter()
  const { t } = useLocale()
  const [picking, setPicking] = useState(false)

  const open = (g: QuickActionGroup) => {
    setPicking(false)
    router.push(g.playerCount >= 2 ? `/groups/${g.id}/games/new` : `/groups/${g.id}`)
  }

  const sorted = [...groups].sort((a, b) =>
    (b.lastGameDate ?? '').localeCompare(a.lastGameDate ?? ''),
  )

  return (
    <>
      <button
        type="button"
        onClick={() => (groups.length === 1 ? open(groups[0]) : setPicking(true))}
        className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl font-bold text-[15px] text-black active:opacity-85 transition-opacity min-h-[52px]"
        style={{ background: GOLD }}
      >
        <CardsIcon />
        {t.groups.cashTable}
      </button>

      <BottomSheet open={picking} onClose={() => setPicking(false)} title={t.groups.pickGroup}>
        <IosListGroup>
          {sorted.map((g) => (
            <IosListRow
              key={g.id}
              onClick={() => open(g)}
              className="py-3.5 min-h-[56px]"
            >
              <p className="text-[16px] font-medium text-text-primary truncate">{g.name}</p>
              {g.playerCount < 2 && (
                <p className="text-xs mt-0.5 text-warning">{t.groups.needsTwoPlayers}</p>
              )}
            </IosListRow>
          ))}
        </IosListGroup>
      </BottomSheet>
    </>
  )
}

function CardsIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      className="w-5 h-5"
      aria-hidden
    >
      <rect x="3.5" y="5" width="11" height="15" rx="2" />
      <path d="M17 7.5l2.6.9a1.8 1.8 0 0 1 1.1 2.3l-3.4 9.6a1.8 1.8 0 0 1-2.3 1.1l-1.6-.6" />
    </svg>
  )
}
