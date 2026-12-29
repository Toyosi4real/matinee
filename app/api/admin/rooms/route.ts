import { adminKey, answer, refuse } from '@/lib/admin-auth'
import { lite } from '@/lib/admin-view'
import { anyFilmById } from '@/lib/catalogue'
import { openRooms } from '@/lib/rooms-admin'

/** The rooms that are open right now, with the film each one is watching. */
export async function GET(request: Request): Promise<Response> {
  const no = refuse(request)
  if (no) return no
  const found = await openRooms(adminKey()!)
  if (found.state !== 'up') return answer(found)
  return answer({ ...found, rooms: found.rooms.map((r) => { const f = anyFilmById.get(r.film); return { ...r, watching: f ? lite(f) : null } }) })
}
