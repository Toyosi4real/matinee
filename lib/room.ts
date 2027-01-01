'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

export const ROOMS = process.env.NEXT_PUBLIC_ROOMS ?? ''
/** A room code out of whatever was typed or pasted: "abc 234", "ABC-234", or the whole invite link. Null when there is none in it. */
export function codeIn(text: string): string | null {
  const code = (/\/room\/([^/?#\s]+)/i.exec(text)?.[1] ?? text).replace(/[\s-]+/g, '').toUpperCase()
  return /^[A-Z0-9]{6}$/.test(code) ? code : null
}
export interface RoomState { film: string; playing: boolean; position: number; at: number; by: string; holding: boolean }
/** `signedIn` is said by the room server, which has checked it. Everybody else is a guest, whatever they call themself. */
export interface Person { id: number; name: string; ready: boolean; signedIn?: boolean }
export interface ChatLine { name: string; signedIn?: boolean; text: string; film: number; at: number }
export interface Echo { t: number; k: string }
export interface Burst extends Echo { name: string; n: number }
export type Status = 'connecting' | 'open' | 'again' | 'full' | 'gone'
interface Message { type: string; state?: RoomState; people?: Person[]; chat?: ChatLine[]; you?: number; sent?: number; now?: number; echo?: Echo; name?: string }

/** Where the film should be right now, given the room's state and how far our clock is from the server's. */
export const target = (s: RoomState, offset: number, now = Date.now()): number => (s.playing ? s.position + Math.max(0, now + offset - s.at) / 1000 : s.position)

/**
 * What a video has to do to be where the room is. When the room's clock has run past the end, the film is over and stays over:
 * a video that has ended starts from the beginning when it is told to play, so it must not be told to.
 */
export function follow(s: RoomState, offset: number, video: { at: number; length: number; paused: boolean }, now = Date.now()): { seek: number | null; play: boolean; pause: boolean } {
  const end = Math.max(0, video.length - 0.3)
  const want = target(s, offset, now)
  const over = want >= end
  const to = Math.min(want, end)
  return { seek: Math.abs(video.at - to) > (s.playing ? 0.8 : 0.08) ? to : null, play: s.playing && video.paused && !over, pause: !s.playing && !video.paused }
}

/**
 * Passes on at most one value every `gap` milliseconds, and always the last one. Dragging along the film's bar asks for a new place
 * sixty times a second; the room server ends a connection that talks that much.
 */
export function paced<T>(send: (value: T) => void, gap: number): ((value: T) => void) & { stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined
  let waiting: { value: T } | null = null
  const rest = (): void => { timer = setTimeout(() => { timer = undefined; if (waiting) { const { value } = waiting; waiting = null; send(value); rest() } }, gap) }
  return Object.assign((value: T): void => { if (timer) waiting = { value }; else { send(value); rest() } }, { stop: () => { clearTimeout(timer); timer = undefined; waiting = null } })
}

export interface Room {
  status: Status; state: RoomState | null; people: Person[]; chat: ChatLine[]; you: number; offset: number; burst: Burst | null
  play: (position: number) => void; pause: (position: number) => void; seek: (position: number) => void; stalled: () => void; ready: () => void; say: (text: string) => void; react: (kind: string) => void
}

/** True for somebody who should be marked as a guest. "Guest", "Guest 2" and "Ann (guest)" say so already. */
export const marked = (p: { name: string; signedIn?: boolean }): boolean => !p.signedIn && !/^Guest( \d+)?$|\(guest\)$/.test(p.name)

/** A pass with the account's name for one room. Empty when nobody is signed in, and the room then takes the person for a guest. */
async function askPass(room: string): Promise<string> {
  try {
    const r = await fetch('/api/account/room-pass', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ room }) })
    return r.ok ? ((await r.json()) as { pass: string }).pass : ''
  } catch { return '' }
}

export function useRoom(code: string, name: string | null, signedIn = false): Room {
  const [status, setStatus] = useState<Status>('connecting')
  const [state, setState] = useState<RoomState | null>(null)
  const [people, setPeople] = useState<Person[]>([])
  const [chat, setChat] = useState<ChatLine[]>([])
  const [you, setYou] = useState(0)
  const [offset, setOffset] = useState(0)
  const [burst, setBurst] = useState<Burst | null>(null)
  const count = useRef(0)
  const socket = useRef<WebSocket | null>(null)
  const best = useRef(Infinity)

  useEffect(() => {
    if (!name || !ROOMS) return
    let closed = false
    let tries = 0
    let again: ReturnType<typeof setTimeout>
    let ping: ReturnType<typeof setInterval>
    // A pass lasts two minutes, so every connection asks for its own.
    const open = async (): Promise<void> => {
      const pass = signedIn ? await askPass(code) : ''
      if (closed) return
      const ws = new WebSocket(`${ROOMS.replace(/^http/, 'ws')}/rooms/${encodeURIComponent(code)}/live?name=${encodeURIComponent(name)}${pass && `&pass=${encodeURIComponent(pass)}`}`)
      socket.current = ws
      const beat = (): void => { if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'ping', sent: performance.now() })) }
      ws.onopen = () => { tries = 0; best.current = Infinity; beat(); setTimeout(beat, 400); setTimeout(beat, 1200); ping = setInterval(beat, 5000) }
      ws.onmessage = (e) => {
        let m: Message
        try { m = JSON.parse(String(e.data)) as Message } catch { return }
        if (m.type === 'welcome') { setStatus('open'); setYou(m.you ?? 0); setChat(m.chat ?? []); if (best.current === Infinity && m.now) setOffset(m.now - Date.now()) }
        if (m.type === 'pong' && m.sent !== undefined && m.now) {
          // The quickest answer gives the truest reading of the server's clock.
          const trip = performance.now() - m.sent
          if (trip < best.current) { best.current = trip; setOffset(m.now + trip / 2 - Date.now()) }
        }
        if (m.type === 'react' && m.echo) setBurst({ ...m.echo, name: m.name ?? '', n: ++count.current })
        if (m.state) setState(m.state)
        if (m.people) setPeople(m.people)
        if (m.type === 'chat' && m.chat) setChat((c) => [...c, ...m.chat!].slice(-100))
      }
      ws.onclose = (e) => {
        clearInterval(ping)
        if (closed) return
        if (e.code === 4001) { setStatus('full'); return }
        // The room may have closed, or the connection dropped. Asking the server tells the two apart.
        void fetch(`${ROOMS}/rooms/${encodeURIComponent(code)}`).then((r) => {
          if (closed) return
          if (r.status === 404) { setStatus('gone'); return }
          setStatus('again'); again = setTimeout(() => void open(), Math.min(8000, 800 * 2 ** tries++))
        }, () => { if (!closed) { setStatus('again'); again = setTimeout(() => void open(), Math.min(8000, 800 * 2 ** tries++)) } })
      }
    }
    void open()
    return () => { closed = true; clearTimeout(again); clearInterval(ping); socket.current?.close() }
  }, [code, name, signedIn])

  const send = useCallback((m: object): void => { if (socket.current?.readyState === 1) socket.current.send(JSON.stringify(m)) }, [])
  const seek = useMemo(() => paced((position: number) => send({ type: 'seek', position }), 200), [send])
  useEffect(() => seek.stop, [seek])
  return {
    status, state, people, chat, you, offset, burst,
    // Play and pause say where the film is, so a seek that is still waiting would undo them.
    play: useCallback((position) => { seek.stop(); send({ type: 'play', position }) }, [send, seek]), pause: useCallback((position) => { seek.stop(); send({ type: 'pause', position }) }, [send, seek]),
    seek, stalled: useCallback(() => send({ type: 'stalled' }), [send]),
    ready: useCallback(() => send({ type: 'ready' }), [send]), say: useCallback((text) => send({ type: 'chat', text }), [send]), react: useCallback((kind) => send({ type: 'react', text: kind }), [send]),
  }
}
