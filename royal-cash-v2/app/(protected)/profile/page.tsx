'use client'

import { useEffect, useState } from 'react'
import { dateTag } from '@/lib/i18n/types'
import { useLocale } from '@/lib/i18n/locale-context'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { ConfirmSheet } from '@/components/ui/confirm-sheet'
import { Loading } from '@/components/ui/loading'
import { ProfileStatCard } from '@/components/profile/profile-stat-card'
import { createClient } from '@/lib/supabase/client'
import { getPersonalStats, type PersonalStats } from '@/lib/db/profile'
import {
  updateProfileAction,
  resetMyStatsAction,
  undoMyStatsResetAction,
  deleteMyAccountAction,
} from '@/app/actions/profile'
import { useAuth } from '@/hooks/use-auth'
import { useRouter } from 'next/navigation'
import { BalanceChart } from '@/components/profile/balance-chart'
import { AvatarUploader } from '@/components/profile/avatar-uploader'
import { PlayerAvatar } from '@/components/games/player-avatar'
import { ContactLink } from '@/components/layout/contact-link'
import { LegalLinks } from '@/components/legal/legal-links'

function getSaveErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const message = (err as { message: unknown }).message
    if (typeof message === 'string' && message.trim()) return message
  }
  return fallback
}

const symbol = '₪'

function formatSignedAmount(amount: number): string {
  const abs = Math.abs(amount)
  if (amount > 0) return `+${symbol}${abs}`
  if (amount < 0) return `-${symbol}${abs}`
  return `${symbol}0`
}

function formatWinAmount(amount: number): string {
  if (amount <= 0) return `${symbol}0`
  return `+${symbol}${amount}`
}

// SVG icons — outline style, 40×40
function IconController() {
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-white">
      <rect x="2" y="6" width="20" height="12" rx="3" />
      <path d="M6 12h4M8 10v4" />
      <circle cx="16" cy="11" r="1" fill="currentColor" stroke="none" />
      <circle cx="18" cy="13" r="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

function IconChart() {
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-white">
      <rect x="3" y="12" width="4" height="9" rx="1" />
      <rect x="10" y="7" width="4" height="14" rx="1" />
      <rect x="17" y="3" width="4" height="18" rx="1" />
      <path d="M5 8l5-3 4 2 5-4" />
      <path d="M17 3l3-1-1 3" />
    </svg>
  )
}

function IconTarget() {
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-white">
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" />
      <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
    </svg>
  )
}

function IconTrophy() {
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-white">
      <path d="M6 2h12v8a6 6 0 01-12 0V2z" />
      <path d="M6 5H3a2 2 0 000 4h3" />
      <path d="M18 5h3a2 2 0 010 4h-3" />
      <path d="M12 16v4" />
      <path d="M8 20h8" />
    </svg>
  )
}

function IconPerson() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-text-muted">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
    </svg>
  )
}

function IconEdit() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-accent">
      <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  )
}

export default function ProfilePage() {
  const { t, locale } = useLocale()
  const [stats, setStats] = useState<PersonalStats | null>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [editOpen, setEditOpen] = useState(false)
  const [phoneDraft, setPhoneDraft] = useState('')
  const [nameDraft, setNameDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [resetOpen, setResetOpen] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [undoing, setUndoing] = useState(false)
  const [resetError, setResetError] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const { signOut } = useAuth()
  const router = useRouter()

  useEffect(() => {
    let cancelled = false
    const supabase = createClient()
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user || cancelled) return
      setUserId(user.id)
      getPersonalStats(supabase, user.id)
        .then((data) => {
          if (cancelled) return
          setStats(data)
          setPhoneDraft(data.profile.phone ?? '')
          setNameDraft(data.profile.full_name ?? (user.user_metadata?.full_name as string | undefined) ?? '')
        })
        .catch((err) => console.error('Failed to load profile:', err))
        .finally(() => { if (!cancelled) setLoading(false) })
    })
    return () => { cancelled = true }
  }, [])

  async function handleSaveDetails() {
    setSaving(true)
    setSaveError('')
    try {
      const trimmedName = nameDraft.trim() || null
      const trimmedPhone = phoneDraft.trim() || null

      await updateProfileAction({
        full_name: nameDraft.trim(),
        phone: phoneDraft.trim(),
      })

      try {
        const supabase = createClient()
        const {
          data: { user },
        } = await supabase.auth.getUser()
        if (user) {
          const fresh = await getPersonalStats(supabase, user.id)
          setStats(fresh)
          setPhoneDraft(fresh.profile.phone ?? '')
          setNameDraft(fresh.profile.full_name ?? '')
        }
      } catch (reloadErr) {
        console.error('Profile saved but stats reload failed:', reloadErr)
        setStats((prev) =>
          prev
            ? {
                ...prev,
                profile: {
                  ...prev.profile,
                  phone: trimmedPhone,
                  full_name: trimmedName ?? '',
                },
              }
            : prev,
        )
      }
      setEditOpen(false)
    } catch (err) {
      setSaveError(getSaveErrorMessage(err, t.common.error))
      console.error('Failed to update profile:', err)
    } finally {
      setSaving(false)
    }
  }

  async function handleUndoReset() {
    if (undoing) return
    setUndoing(true)
    setResetError('')
    try {
      await undoMyStatsResetAction()

      const supabase = createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (user) setStats(await getPersonalStats(supabase, user.id))
    } catch (err) {
      console.error('Failed to undo stats reset:', err)
      setResetError(
        err instanceof Error && err.message === 'undo_reset_needs_migration'
          ? t.profile.undoResetNeedsMigration
          : t.profile.undoResetFailed,
      )
    } finally {
      setUndoing(false)
    }
  }

  // Required by App Store guideline 5.1.1(v). The sign-out afterwards is
  // not cosmetic: the session's refresh token is already dead once the
  // account is gone, so without it the app sits on a token that cannot be
  // renewed and fails on the next request instead of showing the login.
  async function handleDeleteAccount() {
    setDeleteError('')
    try {
      await deleteMyAccountAction()
      try {
        await signOut()
      } catch (signOutErr) {
        console.error('Account deleted but sign-out failed:', signOutErr)
      }
      router.replace('/login')
    } catch (err) {
      console.error('Failed to delete account:', err)
      setDeleteError(
        err instanceof Error && err.message === 'delete_account_needs_migration'
          ? t.profile.deleteAccountNeedsMigration
          : t.profile.deleteAccountFailed,
      )
      // Deliberately not re-thrown: the sheet has nowhere to show an
      // error, so letting it close puts the message on the screen behind
      // it instead of leaving the user staring at a sheet that did nothing.
    }
  }

  async function handleResetStats() {
    if (resetting) return
    setResetting(true)
    setResetError('')
    try {
      await resetMyStatsAction()

      const supabase = createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (user) setStats(await getPersonalStats(supabase, user.id))

      setResetOpen(false)
    } catch (err) {
      console.error('Failed to reset stats:', err)
      setResetError(
        err instanceof Error && err.message === 'reset_needs_migration'
          ? t.profile.resetStatsNeedsMigration
          : t.profile.resetStatsFailed,
      )
    } finally {
      setResetting(false)
    }
  }

  if (loading) {
    return (
      <>
        <PageHeader title={t.profile.title} />
        <div className="flex-1 flex items-center justify-center">
          <Loading />
        </div>
      </>
    )
  }

  const profile = stats?.profile
  const resolvedName = profile?.full_name || profile?.email?.split('@')[0] || ''
  const gamesPlayed = stats?.gamesPlayed ?? 0
  const totalBalance = stats?.totalBalance ?? 0
  const biggestWin = stats?.biggestWin ?? 0
  const winRate = stats?.winRatePercent ?? 0
  const customAvatarUrl = profile?.custom_avatar_url ?? null

  return (
    <>
      <PageHeader title={t.profile.title} />

      <main className="flex-1 px-4 py-3 flex flex-col gap-3">
        {/* Greeting — the photo lives in its own card below, where there is
            room for the two actions that go with it. */}
        <div className="flex items-center gap-3">
          <PlayerAvatar
            playerId={userId ?? resolvedName}
            imageUrl={customAvatarUrl}
            name={resolvedName}
            size={56}
          />
          {resolvedName && (
            <p className="text-lg font-bold text-text-primary leading-snug">
              {t.profile.greeting}, {resolvedName}
            </p>
          )}
        </div>

        {/* Stats grid */}
        <div className="grid grid-cols-2 gap-2">
          <ProfileStatCard
            icon={<IconController />}
            label={t.groups.gamesPlayed}
            value={String(gamesPlayed)}
            valueClassName="text-accent"
          />
          <ProfileStatCard
            icon={<IconChart />}
            label={t.profile.totalProfitLoss}
            value={formatSignedAmount(totalBalance)}
            valueClassName={totalBalance >= 0 ? 'text-positive' : 'text-negative'}
          />
          <ProfileStatCard
            icon={<IconTarget />}
            label={t.profile.winPercent}
            value={`${winRate}%`}
            valueClassName="text-[#c084fc]"
          />
          <ProfileStatCard
            icon={<IconTrophy />}
            label={t.profile.personalBest}
            value={formatWinAmount(biggestWin)}
            valueClassName="text-[#22d3ee]"
          />
        </div>

        {!stats?.hasLinkedPlayers && (
          <p className="text-xs text-text-muted text-center px-1">
            {t.profile.notLinked}
          </p>
        )}

        {/* Personal details card */}
        <div className="rounded-[var(--radius-card)] bg-surface-elevated border border-border overflow-hidden">
          <div className="flex ltr:flex-row-reverse items-center justify-between px-3 py-2 border-b border-border">
            <button
              type="button"
              onClick={() => {
                setPhoneDraft(profile?.phone ?? '')
                setNameDraft(profile?.full_name ?? '')
                setEditOpen(true)
              }}
              className="flex items-center gap-1 min-h-[40px]"
            >
              <IconEdit />
              <span className="text-sm text-accent">{t.common.edit}</span>
            </button>
            <div className="flex ltr:flex-row-reverse items-center gap-2">
              <span className="text-sm font-semibold text-text-primary">
                {t.profile.personalDetails}
              </span>
              <IconPerson />
            </div>
          </div>

          <div className="flex ltr:flex-row-reverse items-center justify-between px-3 py-2 border-b border-border">
            <p className="text-sm text-text-secondary truncate max-w-[55%]">
              {profile?.full_name || t.profile.noName}
            </p>
            <span className="text-xs text-text-muted shrink-0">{t.profile.fullName}</span>
          </div>

          <div className="flex ltr:flex-row-reverse items-center justify-between px-3 py-2">
            <p className="text-sm text-text-secondary" dir="ltr">
              {profile?.phone || t.profile.noPhone}
            </p>
            <div className="flex ltr:flex-row-reverse items-center gap-1.5 shrink-0">
              <span className="text-xs text-text-muted">{t.profile.phoneForBit}</span>
              <span className="text-accent font-bold text-sm">₿</span>
            </div>
          </div>
        </div>

        {/* Changing the photo writes it to every player row the account is
            linked to, so the seat and the member list pick it up with the
            group screen's next load — no need to touch either from here. */}
        {userId && (
          <div className="rounded-[var(--radius-card)] bg-surface-elevated border border-border px-3 py-3">
            <AvatarUploader
              userId={userId}
              seedId={userId}
              name={resolvedName}
              imageUrl={customAvatarUrl}
              onChange={(url) =>
                setStats((prev) =>
                  prev
                    ? { ...prev, profile: { ...prev.profile, custom_avatar_url: url } }
                    : prev,
                )
              }
            />
          </div>
        )}

        {stats?.hasLinkedPlayers && !!stats.gameHistory?.length && (
          <BalanceChart history={stats.gameHistory} />
        )}

        {stats?.hasLinkedPlayers && (
          <section>
            <p className="text-sm font-semibold text-text-primary mb-2">
              {t.profile.gameHistoryTitle}
            </p>
            {!stats.gameHistory?.length ? (
              <p className="text-sm text-text-muted text-center py-4">
                {t.profile.noGameHistory}
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {stats.gameHistory.map((entry) => (
                  <li
                    key={`${entry.gameId}-${entry.tableDisplayName}`}
                    className="rounded-[var(--radius-card)] bg-surface-elevated border border-border px-4 py-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-text-primary truncate">
                          {entry.gameName}
                        </p>
                        <p className="text-xs text-text-muted mt-0.5 truncate">
                          {entry.groupName}
                          {entry.tableDisplayName && (
                            <>
                              {' · '}
                              {t.profile.playedAs} {entry.tableDisplayName}
                            </>
                          )}
                        </p>
                        <p className="text-xs text-text-muted mt-0.5">
                          {new Date(entry.gameDate).toLocaleDateString(dateTag(locale), { timeZone: 'UTC' })}
                        </p>
                      </div>
                      <p
                        className={`text-sm font-bold shrink-0 ${
                          entry.finalBalance >= 0 ? 'text-positive' : 'text-negative'
                        }`}
                        dir="ltr"
                      >
                        {entry.finalBalance >= 0 ? '+' : ''}
                        {symbol}
                        {Math.abs(entry.finalBalance)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section className="pt-1">
          <ContactLink variant="row" />
          <LegalLinks className="mt-3" />
        </section>

        {/* Start the personal count over. Nothing is deleted — a reset mark
            on the profile means only later games count towards these
            numbers, so the group history is left intact. */}
        <section className="pt-2 pb-2">
          {resetError && (
            <p className="mb-2 text-sm text-negative text-center">
              {resetError}
            </p>
          )}
          {/* A reset hides rather than deletes, so the way back belongs right
              here next to the way in — offered only once there is something
              to put back. */}
          {stats?.statsResetAt ? (
            <>
              <button
                type="button"
                onClick={handleUndoReset}
                disabled={undoing}
                className="w-full py-3 rounded-[10px] border border-accent/40 bg-accent/10 text-[14px] font-medium text-accent active:bg-accent/20 transition-colors min-h-[44px] disabled:opacity-50"
              >
                {undoing ? t.profile.undoResetting : t.profile.undoReset}
              </button>
              <p className="mt-2 text-xs text-text-muted text-center px-1">
                {t.profile.undoResetHint}
              </p>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setResetError('')
                  setResetOpen(true)
                }}
                className="w-full py-3 rounded-[10px] border border-negative/30 bg-negative/5 text-[14px] font-medium text-negative active:bg-negative/10 transition-colors min-h-[44px]"
              >
                {resetting ? t.profile.resetting : t.profile.resetStats}
              </button>
              <p className="mt-2 text-xs text-text-muted text-center px-1">
                {t.profile.resetStatsHint}
              </p>
            </>
          )}
        </section>

        {/* Leaving has to be as available as joining was — and an account
            you cannot delete from inside the app is an automatic App Store
            rejection under guideline 5.1.1(v). */}
        <section className="pb-4">
          {deleteError && (
            <p className="mb-2 text-sm text-negative text-center">
              {deleteError}
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              setDeleteError('')
              setDeleteOpen(true)
            }}
            className="w-full py-3 rounded-[10px] text-[14px] font-medium
              text-negative active:opacity-60 transition-opacity min-h-[44px]"
          >
            {t.profile.deleteAccount}
          </button>
          <p className="mt-1 text-xs text-text-muted text-center px-1 leading-snug">
            {t.profile.deleteAccountHint}
          </p>
        </section>
      </main>

      <BottomSheet
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={t.profile.editDetails}
      >
        <div className="px-4 pb-6 flex flex-col gap-4">
          <Input
            label={t.profile.fullName}
            type="text"
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            placeholder={t.profile.noName}
          />
          <Input
            label={t.profile.phoneForBit}
            type="tel"
            inputMode="tel"
            value={phoneDraft}
            onChange={(e) => setPhoneDraft(e.target.value)}
            placeholder="0501234567"
            dir="ltr"
          />
          {saveError && (
            <p className="text-sm text-negative text-center">{saveError}</p>
          )}
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setEditOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button className="flex-1" onClick={handleSaveDetails} disabled={saving}>
              {saving ? t.common.loading : t.common.save}
            </Button>
          </div>
        </div>
      </BottomSheet>

      <ConfirmSheet
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={t.profile.deleteAccountTitle}
        message={t.profile.deleteAccountWarning}
        confirmLabel={t.profile.deleteAccountConfirm}
        cancelLabel={t.common.cancel}
        requireTyping={t.profile.deleteAccountConfirmWord}
        onConfirm={handleDeleteAccount}
      />

      <ConfirmSheet
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title={t.profile.resetStatsTitle}
        message={t.profile.resetStatsWarning}
        confirmLabel={t.profile.resetStatsConfirm}
        cancelLabel={t.common.cancel}
        onConfirm={handleResetStats}
      />
    </>
  )
}
