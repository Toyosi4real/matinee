import { createHmac } from 'node:crypto'

/**
 * The room server knows nothing of accounts. When somebody who is signed in joins a room, the website writes them a pass: their name, the one room it is for
 * and when it runs out, signed with a key that only the two servers have. A name that comes without a pass is a guest's.
 */
export const PASS_MS = 2 * 60_000
export const passKey = (env: Record<string, string | undefined> = process.env): string | null => { const k = (env.ROOMS_KEY ?? '').trim(); return k.length >= 32 ? k : null }
export function roomPass(key: string, room: string, name: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ room: room.toUpperCase(), name, until: now + PASS_MS })).toString('base64url')
  return `${body}.${createHmac('sha256', key).update(`matinee room pass ${body}`).digest('base64url')}`
}
