'use client'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { clock, type Film } from '@/lib/film'
import { marked, ROOMS, useRoom } from '@/lib/room'
import { act, useSaved, useWho } from '@/lib/store'
import { Check, Send } from './icons'
import { ReactionBar } from './echoes'
import { JoinRoom } from './join-room'
import { Player } from './player'

export function RoomView({ code }: { code: string }) {
  const saved = useSaved()
  const { state: who, account } = useWho()
  // Whether this person came in with their account. Signing out in another tab does not throw them out of the room.
  const [known, setKnown] = useState(false)
  const [film, setFilm] = useState<Film | null>(null)
  const [problem, setProblem] = useState('')
  const [name, setName] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [text, setText] = useState('')
  const [copied, setCopied] = useState<'' | 'yes' | 'no'>('')
  const room = useRoom(code, film ? name : null, known)
  const talk = useRef<HTMLDivElement>(null)
  // Whether the newest message is in view. Somebody reading back must not be pulled down by the next one.
  const low = useRef(true)

  useEffect(() => { setDraft((d) => d || saved.name) }, [saved.name])
  useEffect(() => {
    if (!ROOMS) { setProblem('Watch together is switched off on this copy of Matinee.'); return }
    let live = true
    fetch(`${ROOMS}/rooms/${encodeURIComponent(code)}`)
      .then(async (r) => { if (r.status === 404) throw new Error('This room has closed. Rooms close half an hour after the last person leaves.'); if (!r.ok) throw new Error('The room could not be reached.'); return (await r.json()) as { film: string } })
      .then((d) => fetch(`/api/film/${encodeURIComponent(d.film)}`)).then(async (r) => { if (!r.ok) throw new Error('The film in this room is no longer in the catalogue.'); return (await r.json()) as Film })
      .then((f) => live && setFilm(f), (e: Error) => live && setProblem(e instanceof TypeError ? 'The room could not be reached. Check that the app was started with npm start.' : e.message))
    return () => { live = false }
  }, [code])
  // Only the chat scrolls. Scrolling the message into view would move the whole page away from the film on a phone, where the chat is below it.
  const newest = room.chat.at(-1)
  useEffect(() => { const el = talk.current; if (el && low.current) el.scrollTop = el.scrollHeight }, [newest])

  if (problem || room.status === 'gone' || room.status === 'full') {
    return <div className="empty wrap"><h1 className="display">{room.status === 'full' ? 'This room is full' : 'No room here'}</h1><p>{room.status === 'full' ? 'A room holds twelve people.' : room.status === 'gone' ? 'This room has closed.' : problem}</p>{ROOMS && room.status !== 'full' && <JoinRoom key={code} />}<Link href="/browse" className="btn">Find a film</Link></div>
  }
  if (!film) return <div className="empty wrap" role="status"><p className="muted">Finding the room…</p></div>
  if (!name) {
    return (
      <form className="empty wrap join" onSubmit={(e) => { e.preventDefault(); if (account) { setKnown(true); setName(account.name); return } const n = draft.trim() || 'Guest'; act.name(n); setName(n) }}>
        <p className="eyebrow">Watch together · room {code}</p>
        <h1 className="display">{film.title}</h1>
        <p>Everyone in the room sees the same moment of the film. When one of you pauses, it pauses for all.</p>
        {account ? <p>The others see you as <b>{account.name}</b>, the name of your account.</p>
          : <label>What should the others call you?<input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={24} placeholder="Your name" autoFocus /></label>}
        <button type="submit" className="btn main">Join the room</button>
        {who === 'out' && <p>Have an account? <Link href={`/sign-in?next=/room/${code}`} className="meant">Sign in</Link> to join with its name.</p>}
      </form>
    )
  }
  // The browser can refuse the clipboard, and has none at all on a page that is not served securely.
  const copy = (): void => {
    const done = (ok: boolean): void => { setCopied(ok ? 'yes' : 'no'); setTimeout(() => setCopied(''), ok ? 2000 : 5000) }
    try { navigator.clipboard.writeText(location.href).then(() => done(true), () => done(false)) } catch { done(false) }
  }
  return (
    <div className="room wrap">
      <div className="room-main">
        <Player film={film} room={room} />
        <ReactionBar room={room} />
        <div className="room-title">
          <div><p className="eyebrow">Watching together</p><h1>{film.title} <span className="muted">({film.year})</span></h1></div>
          <Link href={`/film/${film.id}`} className="btn small">About the film</Link>
        </div>
      </div>
      <aside className="room-side">
        <div className="room-invite">
          <div><small>Room code</small><b>{code}</b></div>
          <button type="button" className="btn small main" onClick={copy}>{copied === 'yes' ? <><Check width={16} height={16} />Copied</> : 'Copy invite link'}</button>
        </div>
        {copied === 'no' && <p className="muted" role="status">The link could not be copied. Copy this page&rsquo;s address from the address bar instead.</p>}
        <p className={`room-state ${room.status}`} role="status">{room.status === 'open' ? (room.state?.holding ? 'Waiting for someone to load' : room.state?.playing ? `Playing${room.state.by ? ` · started by ${room.state.by}` : ''}` : room.state?.by ? `Paused by ${room.state.by}` : 'Ready when you are. Press play.') : room.status === 'again' ? 'Connection lost. Joining again…' : 'Joining…'}</p>
        <ul className="room-people" aria-label="People in this room">
          {room.people.map((p) => <li key={p.id}><i className={p.ready ? 'ok' : ''} />{p.name}{marked(p) && <small>guest</small>}{p.id === room.you && <small>you</small>}{!p.ready && <small>loading</small>}</li>)}
        </ul>
        <div className="room-chat" aria-live="polite" ref={talk} onScroll={(e) => { const el = e.currentTarget; low.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60 }}>
          {room.chat.length === 0 && <p className="muted">Say hello, or react with the buttons under the film. Reactions are remembered, without names, and play again for whoever watches this film next.</p>}
          {room.chat.map((c, i) => <p key={i}><b>{c.name}{marked(c) && <small>guest</small>}</b><time>{clock(c.film)}</time><span>{c.text}</span></p>)}
        </div>
        <form className="room-say" onSubmit={(e) => { e.preventDefault(); if (text.trim() && room.status === 'open') { low.current = true; room.say(text); setText('') } }}>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="Message the room" aria-label="Message the room" />
          <button type="submit" className="btn small main icon" aria-label="Send" disabled={!text.trim() || room.status !== 'open'}><Send width={18} height={18} /></button>
        </form>
      </aside>
    </div>
  )
}
