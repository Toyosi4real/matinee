import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Tonight } from '@/components/tonight'

export const metadata: Metadata = { title: 'Tonight', description: 'Say how long you have and what you are in the mood for. Matinee plans a film night from the free films that ends when you need it to.' }

export default function Page() {
  return <Suspense><Tonight /></Suspense>
}
