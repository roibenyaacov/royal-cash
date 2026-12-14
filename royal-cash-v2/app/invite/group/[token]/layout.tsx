import type { Metadata } from 'next'
import { APP_STORE_ID } from '@/lib/app-store'
import { getPublicSiteUrl } from '@/lib/site-url'

/**
 * Invite links open the installed iOS app on their own: they are universal
 * links (see app/api/apple-app-site-association/route.ts). This covers the
 * other case, an iPhone without the app: Safari shows Apple's Smart App
 * Banner over the invite, offering the App Store, and "Open" once it is
 * installed hands the app this same invite.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>
}): Promise<Metadata> {
  const { token } = await params
  return {
    itunes: {
      appId: APP_STORE_ID,
      appArgument: `${getPublicSiteUrl()}/invite/group/${encodeURIComponent(token)}`,
    },
  }
}

export default function InviteLayout({ children }: { children: React.ReactNode }) {
  return children
}
