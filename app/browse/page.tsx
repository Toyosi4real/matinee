import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Browse } from '@/components/browse'

export const metadata: Metadata = { title: 'Free films', description: 'Every free film, with filters you can combine and nine ways to sort.' }

export default function Page() {
  return <Suspense><Browse /></Suspense>
}
