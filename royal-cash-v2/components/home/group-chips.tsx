'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { HOME_GROUP_COOKIE } from '@/lib/home-group'
import { useLocale } from '@/lib/i18n/locale-context'
import { Chevron, PlusGlyph } from './home-bits'

export type HomeGroupChip = { id: string; name: string; live: boolean }

/** Makes `groupId` the home group from the next render on. */
export function rememberHomeGroup(groupId: string) {
  document.cookie = `${HOME_GROUP_COOKIE}=${groupId}; path=/; max-age=31536000; samesite=lax`
}

// The groups as chips under the title: the one on screen in gold, a tap on it
// opens the group's page, a tap on another swaps the whole home to it, and the
// dashed chip makes a new one.
// The choice is kept in a cookie so the server renders that group next time.
export function GroupChips({
  groups,
  selectedId,
  onAdd,
}: {
  groups: HomeGroupChip[]
  selectedId: string
  onAdd: () => void
}) {
  const router = useRouter()
  const { t } = useLocale()
  const [pending, startTransition] = useTransition()

  const select = (id: string) => {
    if (pending) return
    if (id === selectedId) {
      router.push(`/groups/${id}`)
      return
    }
    rememberHomeGroup(id)
    startTransition(() => router.refresh())
  }

  return (
    <div className="-mx-4 px-4 flex gap-2 overflow-x-auto no-scrollbar" aria-busy={pending}>
      {groups.map((g) => {
        const on = g.id === selectedId
        return (
          <button
            key={g.id}
            type="button"
            onClick={() => select(g.id)}
            className={`shrink-0 h-9 px-3.5 rounded-full flex items-center gap-1.5 text-sm font-semibold border transition-colors ${
              on
                ? 'bg-accent/15 border-accent/60 text-accent'
                : 'bg-surface border-border text-text-secondary active:bg-surface-elevated'
            }`}
          >
            {g.live && <span className="w-1.5 h-1.5 rounded-full bg-positive" />}
            <span className="max-w-[160px] truncate">{g.name}</span>
            {on && <Chevron className="shrink-0" />}
          </button>
        )
      })}
      <button
        type="button"
        onClick={onAdd}
        className="shrink-0 h-9 px-3.5 rounded-full flex items-center gap-1 text-sm font-semibold border border-dashed border-accent/45 text-accent active:bg-accent/10"
      >
        <PlusGlyph className="w-3.5 h-3.5" />
        {t.home.addGroup}
      </button>
    </div>
  )
}
