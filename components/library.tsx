'use client'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useMemo, useState } from 'react'
import { useCatalogue } from '@/lib/cards'
import type { Card } from '@/lib/film'
import { namer, reason } from '@/lib/names'
import { recommend } from '@/lib/recommend'
import { act, unfinished, useSaved } from '@/lib/store'
import { FilmCard } from './card'
import { Close, Plus } from './icons'

const TABS = [['for-you', 'For you'], ['continue', 'Continue'], ['later', 'Watch later'], ['liked', 'Liked'], ['lists', 'Lists'], ['history', 'History']] as const
type Tab = (typeof TABS)[number][0]

export function Library() {
  const params = useSearchParams()
  const saved = useSaved()
  const { data, failed, retry } = useCatalogue()
  // The tab is part of the address, so a reload, the back button and a link such as /library?tab=later all land on it.
  const wanted = params.get('tab') as Tab | null
  const tab: Tab = TABS.some(([t]) => t === wanted) ? wanted! : 'for-you'
  const setTab = (id: Tab): void => history.replaceState(null, '', id === 'for-you' ? '/library' : `/library?tab=${id}`)
  const [fresh, setFresh] = useState('')
  const [sure, setSure] = useState('')
  const picks = useMemo(() => (data ? recommend(data.films, { liked: saved.liked, disliked: saved.disliked, watched: saved.history.map((h) => h.id) }, reason(data.tree), 24) : []), [data, saved.liked, saved.disliked, saved.history])
  if (failed) return <div className="empty wrap"><h2>Your library could not be opened</h2><p>What you saved is safe in this browser, but the films themselves could not be loaded. Check your connection and try again.</p><button type="button" className="btn main" onClick={retry}>Try again</button></div>
  if (!data) return <div className="wrap page-head" role="status"><h1 className="display">My library</h1><p className="muted">Loading…</p></div>
  const name = namer(data.tree)
  const find = (ids: string[]): Card[] => ids.map((id) => data.byId.get(id)).filter((f) => f !== undefined)
  const genre = (f: Card): string | undefined => (f.genres[0] ? name('genre', f.genres[0]) : undefined)
  const grid = (films: Card[], empty: string, remove?: (id: string) => void) => films.length === 0 ? <div className="empty"><p>{empty}</p><Link href="/browse" className="btn main">Browse the films</Link></div> : (
    <div className="grid">{films.map((f) => <div key={f.id} className="removable"><FilmCard film={f} genre={genre(f)} />{remove && <button type="button" aria-label={`Remove ${f.title}`} onClick={() => remove(f.id)}><Close width={14} height={14} /></button>}</div>)}</div>
  )
  const started = unfinished(saved)
  const watched = find(saved.history.map((h) => h.id))
  return (
    <div className="wrap library">
      <header className="page-head">
        <p className="eyebrow">Kept in this browser only</p>
        <h1 className="display">My library</h1>
        <div className="chips" role="tablist">{TABS.map(([id, label]) => <button type="button" role="tab" aria-selected={tab === id} key={id} className={`chip${tab === id ? ' on' : ''}`} onClick={() => setTab(id)}>{label}</button>)}</div>
      </header>
      {tab === 'for-you' && (picks.length === 0 ? <div className="empty"><h2>Nothing to go on yet</h2><p>Like a film or watch one, and suggestions appear here. Each one tells you which film and which detail led to it.</p><Link href="/browse" className="btn main">Browse the films</Link></div>
        : <div className="grid">{picks.map((p) => <FilmCard key={p.film.id} film={p.film} genre={genre(p.film)} why={`You ${saved.liked.includes(p.because.film.id) ? 'liked' : 'watched'} ${p.because.film.title}: ${p.because.share}`} />)}</div>)}
      {tab === 'continue' && (started.length === 0 ? <div className="empty"><p>Films you have started but not finished wait here.</p><Link href="/browse" className="btn main">Browse the films</Link></div>
        : <div className="grid">{started.map((h) => { const f = data.byId.get(h.id); return f && <div key={f.id} className="removable"><FilmCard film={f} progress={h.seconds / h.length} genre={`${Math.max(1, Math.round((h.length - h.seconds) / 60))} min left`} /><button type="button" aria-label={`Remove ${f.title}`} onClick={() => act.forget(f.id)}><Close width={14} height={14} /></button></div> })}</div>)}
      {tab === 'later' && grid(find(saved.later), 'Press “Watch later” on any film to keep it here.', act.later)}
      {tab === 'liked' && grid(find(saved.liked), 'Films you like collect here, and shape what is suggested to you.', act.like)}
      {tab === 'history' && (
        <>
          {saved.history.length > 0 && (
            <header className="row-head flat">
              <div><p>{watched.length} {watched.length === 1 ? 'film' : 'films'}, newest first. Suggestions and “Continue” are drawn from these.</p></div>
              <button type="button" className="btn small" onClick={() => { if (sure === 'history') { act.forgetAll(); setSure('') } else setSure('history') }} onBlur={() => setSure('')}>{sure === 'history' ? 'Press again to clear it' : 'Clear history'}</button>
            </header>
          )}
          {grid(watched, 'Everything you watch is listed here, newest first.', act.forget)}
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
              <header className="row-head flat"><div><h2>{l.name}</h2><p>{l.films.length} {l.films.length === 1 ? 'film' : 'films'}</p></div><button type="button" className="btn small" onClick={() => (sure === l.id ? act.dropList(l.id) : setSure(l.id))} onBlur={() => setSure('')}>{sure === l.id ? 'Press again to delete' : 'Delete list'}</button></header>
              {l.films.length === 0 ? <p className="muted">Empty. Use “Add to list” on any film page.</p> : grid(find(l.films), '', (id) => act.inList(l.id, id))}
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
