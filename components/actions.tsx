'use client'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { ROOMS } from '@/lib/room'
import { act, useSaved } from '@/lib/store'
import { Check, Clock, Dislike, List, People, Plus, Share, Up } from './icons'

export function FilmActions({ id, title }: { id: string; title: string }) {
  const saved = useSaved()
  const router = useRouter()
  const [lists, setLists] = useState(false)
  const [fresh, setFresh] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const pop = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!lists) return
    const away = (e: PointerEvent): void => { if (!pop.current?.contains(e.target as Node)) setLists(false) }
    const esc = (e: KeyboardEvent): void => { if (e.key !== 'Escape') return; setLists(false); if (pop.current?.contains(document.activeElement)) pop.current.querySelector('button')?.focus() }
    addEventListener('pointerdown', away); addEventListener('keydown', esc)
    return () => { removeEventListener('pointerdown', away); removeEventListener('keydown', esc) }
  }, [lists])
  const fade = useRef<ReturnType<typeof setTimeout>>(undefined)
  const say = (text: string): void => { clearTimeout(fade.current); setNote(text); fade.current = setTimeout(() => setNote(''), 2500 + text.length * 40) }
  useEffect(() => () => clearTimeout(fade.current), [])

  const together = async (): Promise<void> => {
    setBusy(true)
    try {
      const r = await fetch(`${ROOMS}/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ film: id }) })
      const d = (await r.json()) as { code?: string; error?: string }
      if (!r.ok || !d.code) throw new Error(d.error ?? 'The room could not be opened')
      router.push(`/room/${d.code}`)
    } catch (e) { say(e instanceof TypeError ? 'Watch together is not running right now' : (e as Error).message); setBusy(false) }
  }
  const share = async (): Promise<void> => {
    const url = `${location.origin}/film/${id}`
    try { if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title, url }); else { await navigator.clipboard.writeText(url); say('Link copied') } } catch (e) { if ((e as Error).name !== 'AbortError') say('The link could not be shared. Copy it from the address bar.') /* otherwise the share sheet was closed */ }
  }
  const liked = saved.liked.includes(id)
  const disliked = saved.disliked.includes(id)
  const later = saved.later.includes(id)
  const inAny = saved.lists.some((l) => l.films.includes(id))
  return (
    <div className="actions">
      <button type="button" className="btn" aria-pressed={liked} onClick={() => act.like(id)}><Up />{liked ? 'Liked' : 'Like'}</button>
      <button type="button" className="btn icon" aria-pressed={disliked} aria-label="Not for me" title="Not for me" onClick={() => act.dislike(id)}><Dislike /></button>
      <button type="button" className="btn" aria-pressed={later} onClick={() => act.later(id)}>{later ? <Check /> : <Clock />}Watch later</button>
      <span className="pop-wrap" ref={pop}>
        <button type="button" className="btn" aria-expanded={lists} aria-pressed={inAny} onClick={() => setLists(!lists)}><List />Add to list</button>
        {lists && (
          <div className="pop">
            {saved.lists.length === 0 && <p className="muted">Make your first list: a marathon, a mood, films to show a friend.</p>}
            {saved.lists.map((l) => <label key={l.id}><input type="checkbox" checked={l.films.includes(id)} onChange={() => act.inList(l.id, id)} /><span>{l.name}</span><small>{l.films.length}</small></label>)}
            <form onSubmit={(e) => { e.preventDefault(); if (fresh.trim()) { act.newList(fresh, id); setFresh('') } }}>
              <input value={fresh} onChange={(e) => setFresh(e.target.value)} placeholder="New list name" aria-label="New list name" maxLength={60} />
              <button type="submit" className="btn small icon" aria-label="Create list" disabled={!fresh.trim()}><Plus width={18} height={18} /></button>
            </form>
          </div>
        )}
      </span>
      {ROOMS && <button type="button" className="btn" onClick={together} disabled={busy}><People />Watch together</button>}
      <button type="button" className="btn icon" aria-label="Share this film" title="Share" onClick={share}><Share /></button>
      <span className="actions-note" role="status">{note}</span>
    </div>
  )
}
