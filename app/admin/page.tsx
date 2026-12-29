import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { Admin } from '@/components/admin'
import { AdminOff, SignIn } from '@/components/admin-door'
import { adminKey, COOKIE, keyState, MIN_KEY, sessionEnds } from '@/lib/admin-auth'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Control room', robots: { index: false, follow: false } }

/** The owner's control room. Nothing of it is sent to a browser that has not signed in, and none of it exists without a key on the server. */
export default async function AdminPage() {
  const key = adminKey()
  if (!key) return <AdminOff short={keyState() === 'short'} least={MIN_KEY} />
  const ends = sessionEnds(key, (await cookies()).get(COOKIE)?.value)
  return ends === null ? <SignIn /> : <Admin ends={ends} />
}
