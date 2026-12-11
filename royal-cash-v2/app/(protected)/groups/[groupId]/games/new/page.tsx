'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { t } from '@/lib/i18n/dictionary'
import { useLocale } from '@/lib/i18n/locale-context'
import { PageHeader } from '@/components/layout/page-header'
import { Input } from '@/components/ui/input'
import { MoneyInput } from '@/components/ui/money-input'
import { Button } from '@/components/ui/button'
import { Loading } from '@/components/ui/loading'
import { createClient } from '@/lib/supabase/client'
import { getGroup } from '@/lib/db/groups'
import { getGroupGames } from '@/lib/db/games'
import { createGameAction } from '@/app/actions/games'
import { defaultGameName } from '@/lib/display/game-name'
import { FALLBACK_GROUP_BUY_IN, type Currency } from '@/lib/domain/types'

// Opening a table is one tap: the name defaults to today's date and the
// buy-in to the group's setting, both still editable here. The table opens
// empty and players are seated from it ("add players to the game").
export default function CreateGamePage({
  params,
}: {
  params: Promise<{ groupId: string }>
}) {
  const router = useRouter()
  const { locale } = useLocale()
  const [groupId, setGroupId] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const [gameName, setGameName] = useState('')
  const [defaultBuyIn, setDefaultBuyIn] = useState('')
  const [currency] = useState<Currency>('ILS')

  useEffect(() => {
    params.then((p) => setGroupId(p.groupId))
  }, [params])

  useEffect(() => {
    if (!groupId) return
    async function load() {
      const supabase = createClient()
      try {
        const [group, games] = await Promise.all([
          getGroup(supabase, groupId),
          getGroupGames(supabase, groupId).catch(() => []),
        ])
        setDefaultBuyIn(String(group?.default_buy_in ?? FALLBACK_GROUP_BUY_IN))
        setGameName(
          defaultGameName(
            new Date(),
            locale,
            games.map((g) => g.name),
          ),
        )
      } catch (err) {
        console.error('Failed to load group:', err)
        setDefaultBuyIn(String(FALLBACK_GROUP_BUY_IN))
        setGameName(defaultGameName(new Date(), locale))
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [groupId, locale])

  const buyIn = parseInt(defaultBuyIn, 10)
  const canStart = gameName.trim().length > 0 && Number.isInteger(buyIn) && buyIn > 0

  const handleStart = async () => {
    if (!canStart || saving) return
    setSaving(true)
    setError('')
    try {
      const game = await createGameAction(
        groupId,
        gameName.trim(),
        buyIn,
        currency,
        [],
      )
      router.replace(`/groups/${groupId}/games/${game.id}`)
    } catch (err) {
      console.error('Failed to create game:', err)
      setError(t.common.error)
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <>
        <PageHeader title={t.game.newGame} showBack />
        <div className="flex-1 flex items-center justify-center">
          <Loading />
        </div>
      </>
    )
  }

  return (
    <>
      <PageHeader title={t.game.newGame} showBack />

      <main className="flex-1 px-4 py-4 flex flex-col gap-5">
        <div>
          <Input
            label={t.game.gameName}
            value={gameName}
            onChange={(e) => setGameName(e.target.value)}
            maxLength={80}
          />
          <p className="text-xs text-text-muted mt-1.5">{t.game.gameNameHint}</p>
        </div>

        <div>
          <MoneyInput
            label={t.game.defaultBuyIn}
            value={defaultBuyIn}
            onChange={(e) => setDefaultBuyIn(e.target.value.replace(/\D/g, ''))}
            currency={currency}
          />
          <p className="text-xs text-text-muted mt-1.5">{t.game.buyInFromGroupHint}</p>
        </div>

        <p className="text-sm text-text-secondary bg-surface-elevated rounded-lg px-3 py-2.5">
          {t.game.emptyTableHint}
        </p>

        {error && <p className="text-sm text-negative text-center">{error}</p>}

        <div className="mt-auto pt-4">
          <Button
            fullWidth
            size="lg"
            onClick={handleStart}
            disabled={!canStart || saving}
          >
            {saving ? t.common.loading : t.game.openTable}
          </Button>
        </div>
      </main>
    </>
  )
}
