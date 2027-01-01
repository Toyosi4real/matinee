import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { AccountPage } from '@/components/account-forms'
import { signedIn } from '@/lib/signed-in'

export const metadata: Metadata = { title: 'Your account', robots: { index: false } }

export default async function Page() {
  const account = await signedIn()
  if (!account) redirect('/sign-in?next=/account')
  return <AccountPage account={account} />
}
