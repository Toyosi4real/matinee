import { record } from '@/lib/activity'
import { adminKey, answer, refuse } from '@/lib/admin-auth'
import { anyFilmById } from '@/lib/catalogue'
import { closeRoom, isRoomCode, openRooms } from '@/lib/rooms-admin'

/** Closes one room for everybody in it. */
export async function DELETE(request: Request, { params }: { params: Promise<{ code: string }> }): Promise<Response> {
  const no = refuse(request, { change: true })
  if (no) return no
  const code = (await params).code.toUpperCase()
  if (!isRoomCode(code)) return answer({ error: 'That is not a room code.' }, 400)
  const key = adminKey()!
  const before = await openRooms(key)
  const room = before.state === 'up' ? before.rooms.find((r) => r.code === code) : undefined
  const people = await closeRoom(key, code)
  if (people === null) return answer({ error: before.state === 'up' ? 'This room has closed already.' : 'The room server could not be reached.' }, before.state === 'up' ? 404 : 502)
  const film = room && anyFilmById.get(room.film)?.title
  record('room', `Closed room ${code}${film ? `, which was watching “${film}”` : ''} (${people} ${people === 1 ? 'person' : 'people'} in it)`)
  return answer({ closed: true, people })
}
