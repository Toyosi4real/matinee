import type { Metadata } from 'next'
import Link from 'next/link'
import { JoinRoom } from '@/components/join-room'

export const metadata: Metadata = { title: 'Join a room', description: 'Type the code somebody gave you and watch the film together, at the same moment.' }

/** Read here and not from lib/room, which is part of the browser's code: on the server its values cannot be looked at. */
const ROOMS = process.env.NEXT_PUBLIC_ROOMS

export default function Page() {
  return (
    <div className="empty wrap">
      <p className="eyebrow">Watch together</p>
      <h1 className="display">Join a room</h1>
      {ROOMS ? <><p>Type the code a friend read out to you, and you see the same moment of the film as everybody else in the room.</p><JoinRoom focus /><p>No code? Open <Link href="/browse" className="meant">any free film</Link> and press “Watch together” to start a room of your own.</p></>
        : <><p>Watch together is switched off on this copy of Matinee.</p><Link href="/browse" className="btn main">Browse the free films</Link></>}
    </div>
  )
}
