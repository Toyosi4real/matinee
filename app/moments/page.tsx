import type { Metadata } from 'next'
import { Moments } from '@/components/moments'
import { hasKey } from '@/tmdb/api/config'

export const metadata: Metadata = { title: 'Moments', description: 'Swipe through moments from free films and this week’s official trailers.' }
export default function Page() { return <Moments trailers={hasKey} /> }
