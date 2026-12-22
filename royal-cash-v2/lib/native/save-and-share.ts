import { notifySuccess } from './feedback'
import { isNativePlatform } from './platform'
import { shareText } from './share'

const whatsApp = (text: string) =>
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer')

/** Hands a text to the group: the phone's share sheet, or WhatsApp in a browser. */
export async function shareToGroup(text: string, title: string): Promise<void> {
  if (!isNativePlatform() || (await shareText(text, title)) === 'unavailable') whatsApp(text)
}

/**
 * Saves and shares, in the order each platform needs. `save` answers whether it
 * worked. A browser opens a window only inside the tap, so there WhatsApp comes
 * first and this tab saves meanwhile. In the app saving comes first: Android may
 * suspend it as soon as another app is on screen.
 */
export async function saveAndShare(
  text: string,
  title: string,
  save: () => Promise<boolean>,
): Promise<boolean> {
  if (!isNativePlatform()) {
    whatsApp(text)
    return save()
  }
  if (!(await save())) return false
  await shareToGroup(text, title)
  await notifySuccess()
  return true
}
