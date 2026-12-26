'use client'
import { useEffect, useRef, useState } from 'react'
import { ROOMS, type Echo, type Room } from '@/lib/room'

export const REACTIONS: [string, string, string][] = [['laugh', '😂', 'Laugh'], ['love', '❤️', 'Love'], ['wow', '😮', 'Wow'], ['scare', '😱', 'Scared'], ['cry', '😢', 'Moved'], ['clap', '👏', 'Applaud']]
const FACE = new Map(REACTIONS.map(([k, face]) => [k, face]))
interface Float { id: number; face: string; left: number; name?: string; past: boolean }

/**
 * Reactions rising over the film. In a room they come live from the others. Watching alone, the reactions of earlier
 * audiences are replayed at the very moments they happened, so the film is never watched in an empty cinema.
 */
export function Echoes({ film, time, length, playing, room }: { film: string; time: number; length: number; playing: boolean; room?: Room }) {
  const [past, setPast] = useState<Echo[]>([])
  const [floats, setFloats] = useState<Float[]>([])
  const last = useRef(time)
  const next = useRef(0)
  const add = (kind: string, name: string | undefined, isPast: boolean): void => {
    const face = FACE.get(kind)
    if (!face) return
    const id = ++next.current
    setFloats((f) => [...f.slice(-24), { id, face, left: 6 + Math.random() * 82, name, past: isPast }])
    setTimeout(() => setFloats((f) => f.filter((x) => x.id !== id)), 3200)
  }
  useEffect(() => {
    if (!ROOMS) return
    let live = true
    fetch(`${ROOMS}/echoes/${encodeURIComponent(film)}`).then((r) => (r.ok ? r.json() : [])).then((list: Echo[]) => { if (live && Array.isArray(list)) setPast(list) }, () => undefined)
    return () => { live = false }
  }, [film])
  // Live reactions from the room.
  const burst = room?.burst
  useEffect(() => { if (burst) add(burst.k, burst.name, false) }, [burst])
  // Earlier audiences: whatever happened between the last tick and this one, as long as the film simply played on.
  useEffect(() => {
    const from = last.current
    last.current = time
    if (!playing || time <= from || time - from > 1.5) return
    for (const e of past) if (e.t > from && e.t <= time) add(e.k, undefined, true)
  }, [time, playing, past])
  return (
    <>
      <div className="echoes" aria-hidden="true">{floats.map((f) => <span key={f.id} className={f.past ? 'past' : ''} style={{ left: `${f.left}%` }}>{f.face}{f.name && <small>{f.name}</small>}</span>)}</div>
      {past.length > 0 && length > 0 && <div className="echo-map" aria-hidden="true">{past.map((e, i) => <i key={i} style={{ left: `${Math.min(100, (e.t / length) * 100)}%` }} />)}</div>}
    </>
  )
}

export function ReactionBar({ room }: { room: Room }) {
  return (
    <div className="react-bar" role="group" aria-label="React to this moment">
      {REACTIONS.map(([kind, face, label]) => <button type="button" key={kind} onClick={() => room.react(kind)} aria-label={label} title={label} disabled={room.status !== 'open'}>{face}</button>)}
    </div>
  )
}
