import type { Metadata } from 'next'
import { RoomView } from '@/components/room'

export const metadata: Metadata = { title: 'Watch together' }

export default async function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  return <RoomView code={(await params).code.toUpperCase().slice(0, 12)} />
}
