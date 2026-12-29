'use client'
import { useState } from 'react'
import type { Lite } from '@/lib/admin-view'
import { clock } from '@/lib/film'
import type { OpenRoom } from '@/lib/rooms-admin'
import { Still } from './still'

export type Watched = OpenRoom & { watching: Lite | null }
export type Rooms = { state: 'off' | 'down' | 'refused' } | { state: 'up'; rooms: Watched[]; most: number }

const since = (ms: number): string => { const m = Math.max(0, Math.round((Date.now() - ms) / 60_000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ${m % 60} min ago` }
const WHY = {
  off: 'Watch together is switched off on this copy of the site: it was started without the room server. Start it with npm start, with Go installed.',
  down: 'The room server did not answer. It may be starting, or it has stopped.',
  refused: 'The room server is running but does not accept the control room. Start it with the same ADMIN_KEY as the site; npm start does that by itself.',
}

/** The watch-together rooms that are open now. The list refreshes itself every few seconds while this is on screen. */
export function RoomsTab({ rooms, close }: { rooms: Rooms | null; close: (code: string) => Promise<void> }) {
  const [sure, setSure] = useState('')
  const [busy, setBusy] = useState('')
  if (!rooms) return <p className="muted" role="status">Looking…</p>
  if (rooms.state !== 'up') return <section className="ad-block"><header><h2>Rooms</h2></header><p className="ad-none">{WHY[rooms.state]}</p></section>
  const viewers = rooms.rooms.reduce((n, r) => n + r.people.length, 0)
  return (
    <section className="ad-block">
      <header><h2>Rooms open now <small>{rooms.rooms.length} of {rooms.most}</small></h2><p>{viewers} {viewers === 1 ? 'person is' : 'people are'} watching together. A room closes by itself half an hour after the last person leaves. Closing one here ends it for everybody in it at once.</p></header>
      {rooms.rooms.length === 0 ? <p className="ad-none">No room is open. One opens when somebody presses “Watch together” on a film.</p> : (
        <ul className="ad-films">{rooms.rooms.map((r) => (
          <li key={r.code} className="ad-film ad-room">
            <span className="ad-film-pic">{r.watching && <Still film={r.watching} width={330} />}</span>
            <span className="ad-film-text">
              <b><code>{r.code}</code> {r.watching ? r.watching.title : r.film}{r.watching && <small> {r.watching.year}</small>}</b>
              <small>{r.people.length === 0 ? (r.empty >= 60 ? `Empty for ${Math.round(r.empty / 60)} min` : 'Nobody in it yet') : r.holding ? `Waiting for someone to load, at ${clock(r.position)}` : r.playing ? `Playing, at ${clock(r.position)}` : `Paused at ${clock(r.position)}`} · opened {since(r.opened)}</small>
              {r.people.length > 0 && <span className="ad-tags">{r.people.map((p, i) => <i key={i}>{p}</i>)}</span>}
            </span>
            <span className="ad-film-go">
              {sure === r.code
                ? <><button type="button" className="btn small main" disabled={busy === r.code} onClick={() => { setBusy(r.code); void close(r.code).finally(() => { setBusy(''); setSure('') }) }}>{r.people.length > 0 ? `End it for ${r.people.length}` : 'Close it'}</button><button type="button" className="btn small" onClick={() => setSure('')}>Keep</button></>
                : <button type="button" className="btn small" onClick={() => setSure(r.code)}>Close room</button>}
            </span>
          </li>
        ))}</ul>
      )}
    </section>
  )
}
