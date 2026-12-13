import type { Metadata, Viewport } from 'next'
import Script from 'next/script'
import './globals.css'
import { LocaleShell } from '@/components/layout/locale-shell'
import { getLocale, localeMeta } from '@/lib/i18n/get-translations'

const metadataBase = new URL('https://royalcash.app')

const siteName = 'Royal Cash'
const title = 'Royal Cash | סוגרים את הערב בלי כאב ראש'
const description =
  'Royal Cash — אפליקציה לניהול קופה בערבי פוקר עם החבורה. עוקבים אחרי כניסות, הוצאות וחלוקות, וסוגרים את הערב בלי כאב ראש — מהטלפון, בזמן אמת.'
const ogDescription =
  'עוקבים אחרי כניסות, הוצאות וסגירת ערב הוגנת עם החבורה. סוגרים את הערב בלי כאב ראש — מהטלפון, בזמן אמת.'
const imageAlt = 'Royal Cash — סוגרים את הערב בלי כאב ראש'

export const metadata: Metadata = {
  metadataBase,
  title: {
    default: title,
    template: '%s | Royal Cash',
  },
  description,
  applicationName: siteName,
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: siteName,
  },
  openGraph: {
    title,
    description: ogDescription,
    siteName,
    locale: 'he_IL',
    type: 'website',
    url: '/',
    images: [
      {
        url: '/opengraph-image.png',
        width: 1200,
        height: 630,
        alt: imageAlt,
        type: 'image/png',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description: ogDescription,
    images: ['/twitter-image.png'],
  },
}

/**
 * The landing page at "/" is for the web. Inside the iOS app (Capacitor
 * injects its bridge at document start, before this runs) "/" opens on
 * sign-in exactly as it did before the landing page existed. Signed-in
 * visitors never reach "/": proxy.ts sends them to /groups.
 */
const NATIVE_HOME_REDIRECT = `(function(){try{if(location.pathname!=='/')return;var C=window.Capacitor;if((C&&C.isNativePlatform&&C.isNativePlatform())||(window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.bridge)){document.documentElement.style.visibility='hidden';location.replace('/login')}}catch(e){}})()`

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#0f0f0f',
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const locale = await getLocale()
  const meta = localeMeta[locale]

  return (
    <html lang={meta.lang} dir={meta.dir} className="h-full" suppressHydrationWarning>
      <body className="min-h-full flex flex-col">
        <LocaleShell initialLocale={locale}>{children}</LocaleShell>
        <Script id="native-home" strategy="beforeInteractive">
          {NATIVE_HOME_REDIRECT}
        </Script>
      </body>
    </html>
  )
}
