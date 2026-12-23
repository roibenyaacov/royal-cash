import Link from 'next/link'
import { getTranslations } from '@/lib/i18n/get-translations'
import { Button } from '@/components/ui/button'

export default async function NotFound() {
  const t = await getTranslations()
  return (
    <div className="flex flex-col items-center justify-center min-h-dvh px-6 bg-bg">
      <div className="flex flex-col items-center gap-4 max-w-sm w-full">
        <h1 className="text-4xl font-bold text-accent">404</h1>
        <p className="text-text-secondary text-center">{t.common.notFound}</p>
        <Link href="/groups">
          <Button>{t.common.backToGroups}</Button>
        </Link>
      </div>
    </div>
  )
}
