'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale } from '@/lib/i18n/locale-context'
import { Button } from '@/components/ui/button'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Input } from '@/components/ui/input'
import { invitePathFromText } from '@/lib/native/deep-link'

/**
 * "Got an invite link?" — for whoever installed the app from an invite.
 *
 * The App Store does not hand the invite to a freshly installed app: it
 * opens on this screen with no groups, and the link they were sent is back
 * in WhatsApp. The invite page copies it to the clipboard on the way to the
 * App Store, so "Paste" usually finds it; pasting the whole WhatsApp
 * message by hand works too (invitePathFromText picks the link out).
 */
export function PasteInvite({ prominent = false }: { prominent?: boolean }) {
  const { t } = useLocale()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState('')

  const go = (value: string) => {
    const path = invitePathFromText(value)
    if (!path) {
      setError(t.invites.notAnInvite)
      return
    }
    setOpen(false)
    router.push(path)
  }

  const paste = async () => {
    try {
      const clip = await navigator.clipboard.readText()
      setText(clip)
      setError('')
      if (invitePathFromText(clip)) go(clip)
      else setError(t.invites.notAnInvite)
    } catch {
      // Clipboard refused (no permission, or nothing there): the field is
      // still there for a long-press paste.
    }
  }

  return (
    <>
      {prominent ? (
        <Button variant="secondary" onClick={() => setOpen(true)}>
          {t.invites.haveInvite}
        </Button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mx-auto py-2 text-sm text-text-secondary underline underline-offset-4"
        >
          {t.invites.haveInvite}
        </button>
      )}

      <BottomSheet open={open} onClose={() => setOpen(false)} title={t.invites.pasteInviteTitle}>
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-secondary">{t.invites.pasteInviteDesc}</p>
          <Input
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setError('')
            }}
            placeholder="https://royalcash.app/invite/…"
            dir="ltr"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
          />
          {error && <p className="text-sm text-negative">{error}</p>}
          <div className="flex gap-2">
            <Button variant="secondary" className="shrink-0" onClick={paste}>
              {t.invites.pasteFromClipboard}
            </Button>
            <Button fullWidth disabled={!text.trim()} onClick={() => go(text)}>
              {t.invites.openInvite}
            </Button>
          </div>
        </div>
      </BottomSheet>
    </>
  )
}
