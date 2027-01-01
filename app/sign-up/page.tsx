import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { SignUp } from '@/components/account-forms'
import { nextPlace } from '@/lib/account-rules'
import { signedIn } from '@/lib/signed-in'

export const metadata: Metadata = { title: 'Sign up', robots: { index: false } }

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = nextPlace((await searchParams).next)
  if (await signedIn()) redirect(next)
  return <SignUp next={next} />
}
