import { isNativePlatform } from '@/lib/native/platform'

/**
 * Hand the settlement text to the system share sheet.
 *
 * On the web the app opens `wa.me`, which is the only thing a browser can
 * do. Inside the app that is the wrong behaviour twice over: it bounces
 * the user out to Safari and then to WhatsApp, and it assumes WhatsApp is
 * where the group talks. The native sheet lets them send it wherever they
 * actually are, without leaving the app on the way.
 *
 * 'unavailable' means there is no share sheet here (the web, or the plugin
 * is missing), so the caller should fall back to the `wa.me` link.
 * 'dismissed' means the sheet opened and was closed, or threw on the way
 * back from another app: the person already saw their choices, so the
 * caller must not open WhatsApp on top of that.
 */
export type ShareOutcome = 'shared' | 'dismissed' | 'unavailable'

export async function shareText(text: string, title?: string): Promise<ShareOutcome> {
  if (!isNativePlatform()) return 'unavailable'
  let Share: typeof import('@capacitor/share').Share
  try {
    ;({ Share } = await import('@capacitor/share'))
    const { value } = await Share.canShare()
    if (!value) return 'unavailable'
  } catch (err) {
    console.error('Native share unavailable:', err)
    return 'unavailable'
  }
  try {
    await Share.share({ text, title, dialogTitle: title })
    return 'shared'
  } catch {
    // A closed sheet rejects too; not an error worth reporting.
    return 'dismissed'
  }
}
