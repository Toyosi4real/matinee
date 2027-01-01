'use client'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useMemo, useState, useRef } from 'react'
import { useCatalogue } from '@/lib/cards'
import type { Card } from '@/lib/film'
import { namer, reason } from '@/lib/names'
import { recommend } from '@/lib/recommend'
import { tabKeys } from '@/lib/tab-keys'
import { act, load, pack, unfinished, unpack, useSaved, useWho } from '@/lib/store'
import { FilmCard } from './card'
import { Close, Plus } from './icons'

const TABS = [['for-you', 'For you'], ['continue', 'Continue'], ['later', 'Watch later'], ['liked', 'Liked'], ['lists', 'Lists'], ['history', 'History'], ['not', 'Not for me']] as const
type Tab = (typeof TABS)[number][0]

/** Without an account the library is only in this browser, so clearing the browser or changing computers would lose it. An account or a file is the way to keep it. */
function Keep() {
  const { state } = useWho()
  const [note, setNote] = useState('')
  const copy = (): void => {
    const url = URL.createObjectURL(new Blob([pack(load())], { type: 'application/json' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `matinee-library-${new Date().toLocaleDateString('sv')}.json` })
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    setNote('The copy is in your downloads.')
  }
  const bring = async (file: File | undefined): Promise<void> => {
    if (!file) return
    const kept = file.size < 5_000_000 ? unpack(await file.text().catch(() => '')) : null
    if (!kept) { setNote(`“${file.name}” is not a copy of a Matinee library. Nothing was changed.`); return }
    act.restore(kept)
    setNote('Done. What was in the copy has been added to what was here.')
  }
  return (
    <section className="keep">
      <div><h2>Keep a copy</h2><p>{state === 'in' ? 'All of this is in your account, on every device you sign in on. A copy is one small file with everything in it, for you to keep.' : <>All of this is in this browser and nowhere else. <Link href="/sign-up" className="meant">Sign up</Link> and it goes with you to every device. Or save a copy: one small file that brings it back after the browser is cleared, or on another computer.</>}</p></div>
      <div className="keep-go">
        <button type="button" className="btn small" onClick={copy}>Save a copy</button>
        <label className="btn small"><input type="file" accept="application/json,.json" onChange={(e) => { void bring(e.target.files?.[0]); e.target.value = '' }} />Bring a copy back</label>
      </div>
      <p className="keep-note" role="status">{note}</p>
    </section>
  )
}

/** A list's name, and the way to change it. Escape leaves it as it was. */
function ListName({ list }: { list: { id: string; name: string } }) {
  const [text, setText] = useState<string | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const done = (keep: boolean): void => { if (keep && text !== null) act.renameList(list.id, text); setText(null); requestAnimationFrame(() => button.current?.focus()) }
  if (text === null) return <h2>{list.name} <button type="button" ref={button} className="list-rename" aria-label={`Rename ${list.name}`} onClick={() => setText(list.name)}>Rename</button></h2>
  return (
    <form className="list-new" onSubmit={(e) => { e.preventDefault(); done(true) }} onKeyDown={(e) => { if (e.key === 'Escape') done(false) }}>
      <input value={text} onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()} aria-label={`New name for ${list.name}`} maxLength={60} autoFocus />
      <button type="submit" className="btn main small" disabled={!text.trim()}>Save</button>
      <button type="button" className="btn small" onClick={() => done(false)}>Cancel</button>
    </form>
  )
}

export function Library() {
  const params = useSearchParams()
  const saved = useSaved()
  const who = useWho()
  const { data, failed, retry } = useCatalogue()
  // The tab is part of the address, so a reload, the back button and a link such as /library?tab=later all land on it.
  const wanted = params.get('tab') as Tab | null
  const tab: Tab = TABS.some(([t]) => t === wanted) ? wanted! : 'for-you'
  const setTab = (id: Tab): void => history.replaceState(null, '', id === 'for-you' ? '/library' : `/library?tab=${id}`)
  const [fresh, setFresh] = useState('')
  const [sure, setSure] = useState('')
  const picks = useMemo(() => (data ? recommend(data.films, { liked: saved.liked, disliked: saved.disliked, watched: saved.history.map((h) => h.id) }, reason(data.tree), 24) : []), [data, saved.liked, saved.disliked, saved.history])
  if (failed) return <div className="empty wrap"><h2>Your library could not be opened</h2><p>What you saved is safe, but the films themselves could not be loaded. Check your connection and try again.</p><button type="button" className="btn main" onClick={retry}>Try again</button></div>
  if (!data) return <div className="wrap page-head" role="status"><h1 className="display">My library</h1><p className="muted">Loading…</p></div>
  const name = namer(data.tree)
  const find = (ids: string[]): Card[] => ids.map((id) => data.byId.get(id)).filter((f) => f !== undefined)
  const genre = (f: Card): string | undefined => (f.genres[0] ? name('genre', f.genres[0]) : undefined)
  const grid = (films: Card[], empty: string, remove?: (id: string) => void, why?: (id: string) => string | undefined) => films.length === 0 ? <div className="empty"><p>{empty}</p><Link href="/browse" className="btn main">Browse the films</Link></div> : (
    <div className="grid">{films.map((f) => <div key={f.id} className="removable"><FilmCard film={f} genre={genre(f)} why={why?.(f.id)} />{remove && <button type="button" aria-label={`Remove ${f.title}`} onClick={() => remove(f.id)}><Close width={14} height={14} /></button>}</div>)}</div>
  )
  const started = unfinished(saved).filter((h) => data.byId.has(h.id))
  const watched = find(saved.history.map((h) => h.id))
  const seenOn = new Map(saved.history.map((h) => [h.id, new Date(h.at)]))
  const day = (d: Date | undefined): string | undefined => d && `Watched ${d.toLocaleDateString('en', { day: 'numeric', month: 'long', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })}`
  return (
    <div className="wrap library">
      <header className="page-head">
        <p className="eyebrow">{who.state === 'in' ? 'Kept in your account' : who.state === 'out' ? 'Kept in this browser only' : 'Your films'}</p>
        <h1 className="display">My library</h1>
        <div className="chips" role="tablist" aria-label="Parts of your library" onKeyDown={tabKeys}>{TABS.map(([id, label]) => <button type="button" role="tab" aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} key={id} className={`chip${tab === id ? ' on' : ''}`} onClick={() => setTab(id)}>{label}</button>)}</div>
        {who.trouble && <p className="who-wrong" role="status">{who.trouble}</p>}
      </header>
      {tab === 'for-you' && (picks.length === 0 ? <div className="empty"><h2>Nothing to go on yet</h2><p>Like a film or watch one, and suggestions appear here. Each one tells you which film and which detail led to it.</p><Link href="/browse" className="btn main">Browse the films</Link></div>
        : <div className="grid">{picks.map((p) => <FilmCard key={p.film.id} film={p.film} genre={genre(p.film)} why={`You ${saved.liked.includes(p.because.film.id) ? 'liked' : 'watched'} ${p.because.film.title}: ${p.because.share}`} />)}</div>)}
      {tab === 'continue' && (started.length === 0 ? <div className="empty"><p>Films you have started but not finished wait here.</p><Link href="/browse" className="btn main">Browse the films</Link></div>
        : <div className="grid">{started.map((h) => { const f = data.byId.get(h.id); return f && <div key={f.id} className="removable"><FilmCard film={f} progress={h.seconds / h.length} genre={`${Math.max(1, Math.round((h.length - h.seconds) / 60))} min left`} /><button type="button" aria-label={`Remove ${f.title}`} onClick={() => act.forget(f.id)}><Close width={14} height={14} /></button></div> })}</div>)}
      {tab === 'later' && grid(find(saved.later), 'Press “Watch later” on any film to keep it here.', act.later)}
      {tab === 'liked' && grid(find(saved.liked), 'Films you like collect here, and shape what is suggested to you.', act.like)}
      {tab === 'not' && grid(find(saved.disliked), 'Films you mark “Not for me” are kept here. They are left out of your suggestions and of Tonight until you take them off this list.', act.dislike)}
      {tab === 'history' && (
        <>
          {saved.history.length > 0 && (
            <header className="row-head flat">
              <div><p>{watched.length} {watched.length === 1 ? 'film' : 'films'}, newest first. Suggestions and “Continue” are drawn from these.</p></div>
              <button type="button" className="btn small" onClick={() => { if (sure === 'history') { act.forgetAll(); setSure('') } else setSure('history') }} onBlur={() => setSure('')}>{sure === 'history' ? 'Press again to clear it' : 'Clear history'}</button>
            </header>
          )}
          {grid(watched, 'Everything you watch is listed here, newest first.', act.forget, (id) => day(seenOn.get(id)))}
        </>
      )}
      {tab === 'lists' && (
        <div className="lists">
          <form className="list-new" onSubmit={(e) => { e.preventDefault(); if (fresh.trim()) { act.newList(fresh); setFresh('') } }}>
            <input value={fresh} onChange={(e) => setFresh(e.target.value)} placeholder="Name a new list" aria-label="Name a new list" maxLength={60} />
            <button type="submit" className="btn main small" disabled={!fresh.trim()}><Plus width={16} height={16} />Create list</button>
          </form>
          {saved.lists.length === 0 && <div className="empty"><p>Lists are for anything: a horror night, films to show a friend, one director’s work in order.</p></div>}
          {saved.lists.map((l) => (
            <section key={l.id}>
              <header className="row-head flat"><div><ListName list={l} /><p>{l.films.length} {l.films.length === 1 ? 'film' : 'films'}</p></div><button type="button" className="btn small" onClick={() => (sure === l.id ? act.dropList(l.id) : setSure(l.id))} onBlur={() => setSure('')}>{sure === l.id ? 'Press again to delete' : 'Delete list'}</button></header>
              {l.films.length === 0 ? <p className="muted">Empty. Use “Add to list” on any film page.</p> : grid(find(l.films), '', (id) => act.inList(l.id, id))}
            </section>
          ))}
        </div>
      )}
      <Keep />
    </div>
  )
}
