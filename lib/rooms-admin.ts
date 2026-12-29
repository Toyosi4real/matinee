import { createHmac } from 'node:crypto'

/**
 * How the control room talks to the watch-together server. Both make the same token from the owner's key,
 * so the key itself is never sent, and the room server answers nobody who does not have it.
 */
export const roomsToken = (key: string): string => createHmac('sha256', key.trim()).update('matinee rooms admin').digest('hex')
/** Where the room server is. `npm start` says so when it starts the site; empty means watch together is off. */
export const roomsUrl = (env: Record<string, string | undefined> = process.env): string => (env.ROOMS_URL ?? env.NEXT_PUBLIC_ROOMS ?? '').trim().replace(/\/+$/, '')
export const isRoomCode = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9]{6}$/.test(v)

export interface OpenRoom { code: string; film: string; people: string[]; playing: boolean; holding: boolean; position: number; opened: number; empty: number }
export type RoomsAnswer = { state: 'off' } | { state: 'down' } | { state: 'refused' } | { state: 'up'; rooms: OpenRoom[]; most: number }

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').map((x) => x.slice(0, 40)) : [])
/** Reads the room server's list without trusting its shape. */
export function parseRooms(value: unknown): { rooms: OpenRoom[]; most: number } {
  const v = (value && typeof value === 'object' ? value : {}) as { rooms?: unknown; most?: unknown }
  const num = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) ? x : 0)
  const rooms = (Array.isArray(v.rooms) ? v.rooms : []).filter((r): r is Record<string, unknown> => r && typeof r === 'object' && isRoomCode(r.code) && typeof r.film === 'string' && /^Q\d{1,12}$/.test(r.film))
    .map((r) => ({ code: r.code as string, film: r.film as string, people: strings(r.people), playing: r.playing === true, holding: r.holding === true, position: Math.max(0, num(r.position)), opened: num(r.opened), empty: Math.max(0, num(r.empty)) }))
  return { rooms, most: num(v.most) }
}

const call = (key: string, path: string, method: string): Promise<Response> =>
  fetch(`${roomsUrl()}${path}`, { method, headers: { Authorization: `Bearer ${roomsToken(key)}` }, cache: 'no-store', signal: AbortSignal.timeout(4000) })

export async function openRooms(key: string): Promise<RoomsAnswer> {
  if (!roomsUrl()) return { state: 'off' }
  try {
    const r = await call(key, '/admin/rooms', 'GET')
    // The room server refuses when it was started without the key, or with another one.
    return r.ok ? { state: 'up', ...parseRooms(await r.json()) } : { state: 'refused' }
  } catch { return { state: 'down' } }
}

/** Closes a room. The answer is how many people were in it, or null when there was no such room or no server to ask. */
export async function closeRoom(key: string, code: string): Promise<number | null> {
  if (!roomsUrl() || !isRoomCode(code)) return null
  try {
    const r = await call(key, `/admin/rooms/${code.toUpperCase()}`, 'DELETE')
    return r.ok ? Number(((await r.json()) as { people?: unknown }).people) || 0 : null
  } catch { return null }
}
