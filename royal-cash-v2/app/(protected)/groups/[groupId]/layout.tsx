import { RememberGroup } from '@/components/home/remember-group'

export default async function GroupLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ groupId: string }>
}) {
  const { groupId } = await params
  return (
    <>
      <RememberGroup groupId={groupId} />
      {children}
    </>
  )
}
