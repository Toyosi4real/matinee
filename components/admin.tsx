'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Entry } from '@/lib/activity'
import type { CurationView, Listed, Lite, RowView, Status } from '@/lib/admin-view'
import type { Change } from '@/lib/curation'
import { runtime } from '@/lib/film'
import { tabKeys } from '@/lib/tab-keys'
import { ISSUES, type Count, type Health, type IssueId } from '@/lib/health'
import { RoomsTab, type Rooms } from './admin-rooms'
import { Check, Close, Down, Plus, Search } from './icons'
import { Still } from './still'

/** Asks the admin part of the server for something. A session that has ended sends the page back to the sign-in form. */
export async function ask<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  const r = await fetch(`/api/admin/${path}`, { method, cache: 'no-store', ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) })
  const data = (await r.json().catch(() => ({}))) as T & { error?: string }
  if (r.status === 401) { location.reload(); throw new Error('The session has ended. Sign in again.') }
  if (!r.ok) throw new Error(data.error ?? 'The server did not answer as expected.')
  return data
}

const when = (at: number): string => new Date(at).toLocaleString('en', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const size = (bytes: number): string => (bytes >= 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : bytes >= 1024 ? `${Math.round(bytes / 1024)} KB` : `${bytes} bytes`)
const facts = (f: Lite): string => [f.year, runtime(f.minutes), f.directors[0]].filter(Boolean).join(' · ')
const REASONS = ['The video does not play', 'Wrong film in the file', 'Poor copy', 'A question about the rights', 'Not right for this site']
type Do = (change: Change) => Promise<boolean>

/** One film in a list: its picture, its name, and whatever can be done with it. */
function FilmLine({ film, note, children, below }: { film: Lite; note?: ReactNode; children?: ReactNode; below?: ReactNode }) {
  return (
    <li className="ad-film">
      <span className="ad-film-pic"><Still film={film} width={330} /></span>
      <span className="ad-film-text"><b>{film.title}</b><small>{facts(film)}</small>{note}</span>
      <span className="ad-film-go">{children}</span>
      {below}
    </li>
  )
}

/** A search box over the whole catalogue. Picking a film hands it to whoever asked. */
function Finder({ label, verb, onPick, taken }: { label: string; verb: string; onPick: (film: Listed) => void; taken: (film: Listed) => string | null }) {
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Listed[] | null>(null)
  useEffect(() => {
    if (q.trim().length < 2) { setFound(null); return }
    let live = true
    const wait = setTimeout(() => { ask<{ films: Listed[] }>(`films?q=${encodeURIComponent(q.trim())}`).then((d) => live && setFound(d.films.slice(0, 6)), () => live && setFound([])) }, 220)
    return () => { live = false; clearTimeout(wait) }
  }, [q])
  return (
    <div className="ad-finder">
      <label className="ad-input"><Search width={16} height={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={label} aria-label={label} autoComplete="off" spellCheck={false} />{q && <button type="button" aria-label="Clear" onClick={() => setQ('')}><Close width={14} height={14} /></button>}</label>
      {found && (found.length === 0 ? <p className="muted">No film in the catalogue matches.</p> : (
        <ul className="ad-films">{found.map((f) => { const why = taken(f); return <FilmLine key={f.id} film={f} note={why && <em>{why}</em>}><button type="button" className="btn small" disabled={why !== null} onClick={() => { onPick(f); setQ('') }}><Plus width={15} height={15} />{verb}</button></FilmLine> })}</ul>
      ))}
    </div>
  )
}

/** A button for what cannot be taken back: the first press asks, the second does it, and going elsewhere calls it off. */
function Twice({ children, sure, onSure }: { children: ReactNode; sure: string; onSure: () => void }) {
  const [asked, setAsked] = useState(false)
  return <button type="button" className={`btn small${asked ? ' main' : ''}`} onBlur={() => setAsked(false)} onClick={() => { if (asked) onSure(); setAsked(!asked) }}><span aria-live="polite">{asked ? sure : children}</span></button>
}

/** Hiding always asks why, so the reason is there when somebody wonders later where a film went. */
function HideForm({ film, act, close }: { film: Lite; act: Do; close: () => void }) {
  const [reason, setReason] = useState('')
  return (
    <form className="ad-hide" onSubmit={(e) => { e.preventDefault(); if (reason.trim().length >= 3) void act({ do: 'hide', id: film.id, reason }).then((ok) => ok && close()) }}>
      <p>Hide <b>{film.title}</b> from browse, search, Tonight, the categories and its own page. Why?</p>
      <div className="chips">{REASONS.map((r) => <button type="button" key={r} className={`chip${reason === r ? ' on' : ''}`} onClick={() => setReason(r)}>{r}</button>)}</div>
      <div className="ad-hide-go">
        <label className="ad-input"><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="The reason, in a few words" aria-label="Reason for hiding" autoFocus /></label>
        <button type="submit" className="btn small main" disabled={reason.trim().length < 3}>Hide the film</button>
        <button type="button" className="btn small" onClick={close}>Cancel</button>
      </div>
    </form>
  )
}

function RowCard({ row, at, last, act, move }: { row: RowView; at: number; last: number; act: Do; move: (way: number) => void }) {
  const [title, setTitle] = useState(row.title)
  const [line, setLine] = useState(row.line)
  useEffect(() => { setTitle(row.title); setLine(row.line) }, [row.title, row.line])
  const edited = title.trim() !== row.title || line.trim() !== row.line
  const films = row.films ?? []
  return (
    <li className={`ad-row${row.on ? '' : ' off'}`}>
      <div className="ad-row-top">
        <span className="ad-row-move">
          <button type="button" aria-label={`Move ${row.title} up`} disabled={at === 0} onClick={() => move(-1)}><Down style={{ transform: 'rotate(180deg)' }} width={17} height={17} /></button>
          <button type="button" aria-label={`Move ${row.title} down`} disabled={at === last} onClick={() => move(1)}><Down width={17} height={17} /></button>
        </span>
        <form className="ad-row-text" onSubmit={(e) => { e.preventDefault(); if (edited && title.trim()) void act({ do: 'row', id: row.id, title, line }) }}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} aria-label="Row title" className="ad-row-title" />
          <input value={line} onChange={(e) => setLine(e.target.value)} maxLength={120} aria-label="Line under the title" placeholder="A line under the title (optional)" />
          {edited && <span className="ad-row-save"><button type="submit" className="btn small main" disabled={!title.trim()}><Check width={15} height={15} />Save</button><button type="button" className="btn small" onClick={() => { setTitle(row.title); setLine(row.line) }}>Undo</button></span>}
        </form>
        <span className="ad-row-go">
          <button type="button" role="switch" aria-checked={row.on} aria-label={`Show ${row.title} on the home page`} className="ad-switch" onClick={() => void act({ do: 'row', id: row.id, on: !row.on })}><i /></button>
          {!row.builtIn && <Twice sure="Press again to remove it" onSure={() => void act({ do: 'drop', id: row.id })}>Remove</Twice>}
        </span>
      </div>
      <p className="ad-row-note">
        {row.builtIn ? 'Fills itself from the catalogue' : `Hand-picked · ${films.length} ${films.length === 1 ? 'film' : 'films'}`}
        {' · '}{!row.on ? 'switched off' : row.shown > 0 ? `${row.shown} films on the home page now` : row.builtIn ? 'too few films to show' : 'not shown until it has a film'}
      </p>
      {!row.builtIn && (
        <div className="ad-row-films">
          {films.length > 0 && <ul className="ad-picked">{films.map((f) => <li key={f.id}><span>{f.title} <small>{f.year}</small></span><button type="button" aria-label={`Take ${f.title} out of ${row.title}`} onClick={() => void act({ do: 'row', id: row.id, films: films.filter((x) => x.id !== f.id).map((x) => x.id) })}><Close width={13} height={13} /></button></li>)}</ul>}
          {films.length < 40 && <Finder label={`Add a film to ${row.title}`} verb="Add" taken={(f) => (films.some((x) => x.id === f.id) ? 'Already in this row' : f.hidden !== null ? 'Hidden' : null)} onPick={(f) => void act({ do: 'row', id: row.id, films: [...films.map((x) => x.id), f.id] })} />}
        </div>
      )}
    </li>
  )
}

function HomeTab({ cur, act }: { cur: CurationView; act: Do }) {
  const [title, setTitle] = useState('')
  const [line, setLine] = useState('')
  const order = cur.rows.map((r) => r.id)
  const swap = (list: string[], at: number, way: number): string[] => { const next = [...list]; [next[at], next[at + way]] = [next[at + way]!, next[at]!]; return next }
  const pins = cur.pins.map((p) => p.id)
  return (
    <>
      <section className="ad-block">
        <header><h2>What opens the home page</h2><p>The big screen at the top of the first page.</p></header>
        <div className="ad-choice" role="radiogroup" aria-label="What opens the home page">
          {([['new', 'This week’s new films', cur.newFilms ? 'Trailers of the films most watched this week, from TMDB.' : 'Needs a TMDB key. Without one the free films open the page either way.'], ['free', 'Featured free films', 'The films featured below, then celebrated films that change each day.']] as const).map(([value, name, text]) => (
            <button type="button" key={value} role="radio" aria-checked={cur.hero === value} className={cur.hero === value ? 'on' : ''} onClick={() => { if (cur.hero !== value) void act({ do: 'hero', value }) }}><i /><span><b>{name}</b><small>{text}</small></span></button>
          ))}
        </div>
      </section>
      <section className="ad-block">
        <header><h2>Featured films <small>{cur.pins.length} of {cur.limits.pins}</small></h2><p>They come first in the row “Free to watch in full”, and lead the opening screen whenever it shows free films. The first five fit on the opening screen.</p></header>
        {cur.pins.length === 0 ? <p className="ad-none">Nothing is featured. The home page chooses celebrated films by itself, a different set each day.</p> : (
          <ol className="ad-films">{cur.pins.map((f, i) => (
            <FilmLine key={f.id} film={f} note={<em>{i < 5 ? `Place ${i + 1} on the opening screen` : 'In the row only'}</em>}>
              <button type="button" className="btn small icon" aria-label={`Move ${f.title} earlier`} disabled={i === 0} onClick={() => void act({ do: 'pins', ids: swap(pins, i, -1) })}><Down style={{ transform: 'rotate(180deg)' }} width={16} height={16} /></button>
              <button type="button" className="btn small icon" aria-label={`Move ${f.title} later`} disabled={i === pins.length - 1} onClick={() => void act({ do: 'pins', ids: swap(pins, i, 1) })}><Down width={16} height={16} /></button>
              <button type="button" className="btn small" onClick={() => void act({ do: 'unpin', id: f.id })}>Remove</button>
            </FilmLine>
          ))}</ol>
        )}
        {cur.pins.length < cur.limits.pins && <Finder label="Find a film to feature" verb="Feature" taken={(f) => (f.featured ? 'Already featured' : f.hidden !== null ? 'Hidden' : null)} onPick={(f) => void act({ do: 'pin', id: f.id })} />}
      </section>
      <section className="ad-block">
        <header className="ad-split"><div><h2>Rows</h2><p>The shelves further down the home page, in this order. Rename them, switch them off, or add a collection you pick by hand.</p></div>{cur.custom && <Twice sure="Press again: your rows will be lost" onSure={() => void act({ do: 'reset-rows' })}>Put back as made</Twice>}</header>
        <form className="ad-new" onSubmit={(e) => { e.preventDefault(); if (title.trim()) void act({ do: 'collection', title, line, films: [] }).then((ok) => { if (ok) { setTitle(''); setLine('') } }) }}>
          <label className="ad-input"><input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} placeholder="New collection: its title" aria-label="Title of the new collection" /></label>
          <label className="ad-input"><input value={line} onChange={(e) => setLine(e.target.value)} maxLength={120} placeholder="A line under it (optional)" aria-label="Line under the new collection" /></label>
          <button type="submit" className="btn small main" disabled={!title.trim()}><Plus width={15} height={15} />Add collection</button>
        </form>
        <ol className="ad-rows">{cur.rows.map((r, i) => <RowCard key={r.id} row={r} at={i} last={cur.rows.length - 1} act={act} move={(way) => void act({ do: 'rows', order: swap(order, i, way) })} />)}</ol>
      </section>
    </>
  )
}

function Bars({ title, list, most }: { title: string; list: Count[]; most: number }) {
  const top = list.slice(0, most)
  const max = Math.max(1, ...top.map((c) => c[1]))
  return (
    <div className="ad-bars">
      <h3>{title}</h3>
      <ol>{top.map(([label, n]) => <li key={label}><span>{label}</span><i><u style={{ width: `${Math.max(1.5, (n / max) * 100)}%` }} /></i><b>{n.toLocaleString('en')}</b></li>)}</ol>
      {list.length > most && <p className="muted">and {list.length - most} more</p>}
    </div>
  )
}

function CatalogueTab({ cur, act }: { cur: CurationView; act: Do }) {
  const [health, setHealth] = useState<(Health & { hidden: number }) | null>(null)
  const [q, setQ] = useState('')
  const [issue, setIssue] = useState<IssueId | ''>('')
  const [list, setList] = useState<{ films: Listed[]; total: number; more: boolean } | null>(null)
  const [hiding, setHiding] = useState('')
  const [failed, setFailed] = useState('')
  const shown = useRef(0)
  // The list is fetched again after every change, so each film shows what is true of it now.
  const stamp = `${cur.hidden.map((h) => h.id).join()}|${cur.pins.map((p) => p.id).join()}`
  useEffect(() => { ask<Health & { hidden: number }>('health').then(setHealth, (e: Error) => setFailed(e.message)) }, [])
  // The search the list is for. An answer to an earlier one may arrive after it, and must not take its place.
  const wanted = useRef('')
  const load = useCallback((from: number, keep: number): Promise<void> => ask<{ films: Listed[]; total: number; more: boolean }>(`films?${new URLSearchParams({ q, issue, from: String(from) })}`).then((d) => {
    if (wanted.current !== `${issue} ${q}`) return
    setFailed('')
    setList((old) => (from > 0 && old ? { ...d, films: [...old.films, ...d.films] } : d))
    shown.current = Math.max(keep, from + d.films.length)
  }, (e: Error) => setFailed(e.message)), [q, issue])
  useEffect(() => {
    let live = true
    const wait = setTimeout(async () => {
      // After a change, as many films as were on screen are fetched again, page by page.
      const want = shown.current
      await load(0, 0)
      for (let from = 24; live && from < want; from += 24) await load(from, 0)
    }, 200)
    return () => { live = false; clearTimeout(wait) }
  }, [load, stamp])
  useEffect(() => { shown.current = 0; wanted.current = `${issue} ${q}` }, [q, issue])
  const names = Object.fromEntries(ISSUES.map((i) => [i.id, i.name])) as Record<IssueId, string>
  return (
    <>
      <section className="ad-block">
        <header><h2>What the catalogue is made of</h2><p>{health ? `${health.total.toLocaleString('en')} films in the data, ${health.hidden} of them hidden. ${health.healthy.toLocaleString('en')} entries have nothing missing.` : 'Counting…'}</p></header>
        {health && <div className="ad-charts"><Bars title="By decade" list={health.decades} most={20} /><Bars title="By genre" list={health.genres} most={12} /><Bars title="By language" list={health.languages} most={12} /></div>}
      </section>
      <section className="ad-block">
        <header><h2>Find a film, or what is missing</h2><p>Search the whole catalogue, hidden films included, or list the entries with a gap. Any film can be hidden or featured from here.</p></header>
        <label className="ad-input wide"><Search width={16} height={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title, director, actor, year, or a film number like Q151895" aria-label="Search the catalogue" autoComplete="off" spellCheck={false} />{q && <button type="button" aria-label="Clear" onClick={() => setQ('')}><Close width={14} height={14} /></button>}</label>
        <div className="chips" role="group" aria-label="Show films with a gap">
          <button type="button" className={`chip${issue === '' ? ' on' : ''}`} aria-pressed={issue === ''} onClick={() => setIssue('')}>Every film</button>
          {(health?.issues ?? []).map((i) => <button type="button" key={i.id} className={`chip${issue === i.id ? ' on' : ''}`} aria-pressed={issue === i.id} onClick={() => setIssue(issue === i.id ? '' : i.id)}>{i.name}<small>{i.films.toLocaleString('en')}</small></button>)}
        </div>
        {failed && <p className="ad-bad" role="alert">{failed}</p>}
        {list && <p className="muted" role="status">{list.total.toLocaleString('en')} {list.total === 1 ? 'film' : 'films'}{issue ? `: ${names[issue].toLowerCase()}` : ''}</p>}
        {list && list.films.length > 0 && (
          <ul className="ad-films">{list.films.map((f) => (
            <FilmLine key={f.id} film={f}
              note={<>{f.hidden !== null && <em className="hot">Hidden: {f.hidden}</em>}{f.featured && <em>Featured</em>}{f.issues.length > 0 && <span className="ad-tags">{f.issues.map((i) => <i key={i}>{names[i]}</i>)}</span>}</>}
              below={hiding === f.id && <HideForm film={f} act={act} close={() => setHiding('')} />}>
              {f.hidden === null && <Link href={`/film/${f.id}`} className="btn small" prefetch={false}>Open</Link>}
              {f.hidden === null && (f.featured ? <button type="button" className="btn small" onClick={() => void act({ do: 'unpin', id: f.id })}>Unfeature</button> : <button type="button" className="btn small" onClick={() => void act({ do: 'pin', id: f.id })}>Feature</button>)}
              {f.hidden === null ? <button type="button" className="btn small" aria-expanded={hiding === f.id} onClick={() => setHiding(hiding === f.id ? '' : f.id)}>Hide</button> : <button type="button" className="btn small main" onClick={() => void act({ do: 'restore', id: f.id })}>Restore</button>}
            </FilmLine>
          ))}</ul>
        )}
        {list?.more && <button type="button" className="btn small ad-more" onClick={() => void load(list.films.length, 0)}>Show more</button>}
      </section>
    </>
  )
}

function HiddenTab({ cur, act }: { cur: CurationView; act: Do }) {
  return (
    <section className="ad-block">
      <header><h2>Hidden films <small>{cur.hidden.length}</small></h2><p>These are in the data but not on the site: not in browse, search, Tonight or the categories, and their own pages say “not found”. Restoring one puts it back everywhere at once.</p></header>
      {cur.hidden.length === 0 ? <p className="ad-none">No film is hidden. To hide one, find it under Catalogue.</p> : (
        <ul className="ad-films">{cur.hidden.map((f) => <FilmLine key={f.id} film={f} note={<em className="hot">{f.reason}{f.at > 0 && ` · ${when(f.at)}`}</em>}><button type="button" className="btn small main" onClick={() => void act({ do: 'restore', id: f.id })}>Restore</button></FilmLine>)}</ul>
      )}
    </section>
  )
}

function SiteTab({ rooms }: { rooms: Rooms | null }) {
  const [s, setS] = useState<Status | null>(null)
  const [failed, setFailed] = useState('')
  useEffect(() => { ask<Status>('status').then(setS, (e: Error) => setFailed(e.message)) }, [])
  if (failed) return <p className="ad-bad" role="alert">{failed}</p>
  if (!s) return <p className="muted" role="status">Looking…</p>
  return (
    <>
      <section className="ad-block">
        <header><h2>How the site is running</h2></header>
        <dl className="ad-facts">
          <div><dt>TMDB key</dt><dd className={s.tmdb ? 'ok' : 'hot'}>{s.tmdb ? 'Set' : 'Not set'}</dd><small>{s.tmdb ? 'New films, series, trailers and sources are on.' : 'Only the free films are shown. Add TMDB_KEY to .env.local to switch the rest on.'}</small></div>
          <div><dt>Version</dt><dd>{s.version || 'Unknown'}{s.commit && <code>{s.commit}</code>}</dd><small>{s.commit ? 'The version and the commit this copy runs from.' : 'This copy does not run from a git checkout.'}</small></div>
          <div><dt>Build</dt><dd>{s.build ? <code>{s.build.slice(0, 12)}</code> : 'Live reload'}</dd><small>{s.built ? `Built ${when(s.built)}.` : 'Started with npm run dev: pages are made as they are asked for.'}</small></div>
          <div><dt>Room server</dt><dd className={rooms?.state === 'up' ? 'ok' : rooms ? 'hot' : ''}>{!rooms ? 'Looking…' : rooms.state === 'up' ? 'Answering' : rooms.state === 'off' ? 'Off' : rooms.state === 'refused' ? 'Refusing' : 'Not answering'}</dd><small>{!rooms || rooms.state === 'up' ? 'Watch together and remembered reactions.' : rooms.state === 'off' ? 'The site was started without it, so watch together is off.' : rooms.state === 'refused' ? 'It was started without the admin key, so rooms cannot be listed here.' : 'Watch together does not work until it is back.'}</small></div>
          <div><dt>Running since</dt><dd>{when(s.started)}</dd><small>Node {s.node.replace(/^v/, '')}, {s.mode} mode.</small></div>
        </dl>
        {s.problem && <p className="ad-bad" role="alert">{s.problem}</p>}
      </section>
      <section className="ad-block">
        <header><h2>Data on the server</h2><p>The files the site reads and writes.</p></header>
        <div className="ad-table"><table>
          <thead><tr><th scope="col">File</th><th scope="col">Holds</th><th scope="col">Size</th><th scope="col">Last changed</th></tr></thead>
          <tbody>{s.files.map((f) => <tr key={f.name}><th scope="row"><code>{f.name}</code></th><td>{f.what}</td><td>{f.bytes === null ? 'Not there yet' : `${size(f.bytes)}${f.files !== undefined ? ` in ${f.files.toLocaleString('en')} files` : ''}`}</td><td>{f.changed ? when(f.changed) : ''}</td></tr>)}</tbody>
        </table></div>
      </section>
    </>
  )
}

function ActivityTab({ stamp }: { stamp: number }) {
  const [list, setList] = useState<Entry[] | null>(null)
  const [failed, setFailed] = useState('')
  useEffect(() => { ask<{ entries: Entry[] }>('activity').then((d) => setList(d.entries), (e: Error) => setFailed(e.message)) }, [stamp])
  const KIND: Record<Entry['kind'], string> = { access: 'Access', film: 'Film', home: 'Home page', room: 'Room' }
  return (
    <section className="ad-block">
      <header><h2>Activity</h2><p>Everything done in this panel, newest first. The last 500 entries are kept on the server.</p></header>
      {failed ? <p className="ad-bad" role="alert">{failed}</p> : !list ? <p className="muted" role="status">Looking…</p> : list.length === 0 ? <p className="ad-none">Nothing has been done yet.</p>
        : <ol className="ad-log">{list.map((e, i) => <li key={`${e.at}${i}`}><time dateTime={new Date(e.at).toISOString()}>{when(e.at)}</time><i className={e.kind}>{KIND[e.kind]}</i><span>{e.what}</span></li>)}</ol>}
    </section>
  )
}

const TABS = [['home', 'Home page'], ['catalogue', 'Catalogue'], ['hidden', 'Hidden'], ['rooms', 'Rooms'], ['site', 'Site'], ['activity', 'Activity']] as const
type Tab = (typeof TABS)[number][0]

export function Admin({ ends }: { ends: number }) {
  const router = useRouter()
  const [cur, setCur] = useState<CurationView | null>(null)
  const [tab, setTab] = useState<Tab>('home')
  const [failed, setFailed] = useState('')
  const [toast, setToast] = useState<{ text: string; bad: boolean; n: number } | null>(null)
  const [changes, setChanges] = useState(0)
  const [until, setUntil] = useState('')
  const [rooms, setRooms] = useState<Rooms | null>(null)
  const count = useRef(0)

  useEffect(() => { ask<CurationView>('curation').then(setCur, (e: Error) => setFailed(e.message)) }, [])
  useEffect(() => { setUntil(new Date(ends).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })) }, [ends])
  useEffect(() => {
    const read = (): void => { const t = TABS.find(([id]) => id === location.hash.slice(1)); if (t) setTab(t[0]) }
    read()
    addEventListener('hashchange', read)
    return () => removeEventListener('hashchange', read)
  }, [])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), toast.bad ? 7000 : 3500); return () => clearTimeout(t) }, [toast])
  const say = (text: string, bad = false): void => setToast({ text, bad, n: ++count.current })
  const act: Do = useCallback(async (change) => {
    try {
      const next = await ask<CurationView & { what: string }>('curation', change)
      setCur(next); setChanges((n) => n + 1); say(next.what)
      return true
    } catch (e) { say((e as Error).message, true); return false }
  }, [])
  // The rooms are looked at every few seconds while their tab is open, and now and then otherwise, for the number at the top.
  const look = useCallback((): Promise<void> => ask<Rooms>('rooms').then(setRooms, () => setRooms({ state: 'down' })), [])
  useEffect(() => {
    void look()
    const again = setInterval(() => { if (!document.hidden) void look() }, tab === 'rooms' ? 4000 : 30_000)
    return () => clearInterval(again)
  }, [look, tab])
  const closeRoom = async (code: string): Promise<void> => {
    try { const d = await ask<{ people: number }>(`rooms/${code}`, undefined, 'DELETE'); say(`Closed room ${code}${d.people ? `, with ${d.people} in it` : ''}`); setChanges((n) => n + 1) } catch (e) { say((e as Error).message, true) }
    await look()
  }
  const open = rooms?.state === 'up' ? rooms.rooms : null
  const go = (t: Tab): void => { setTab(t); history.replaceState(null, '', `#${t}`) }
  const out = async (): Promise<void> => { try { await ask('session', undefined, 'DELETE') } catch { /* the page is reloaded either way */ } router.refresh() }

  return (
    <div className="wrap ad">
      <header className="page-head ad-head">
        <div><p className="eyebrow">Control room</p><h1 className="display">Backstage</h1></div>
        <div className="ad-head-go"><span className="muted">{until && `Signed in until ${until}`}</span><Link href="/" className="btn small">See the site</Link><button type="button" className="btn small" onClick={() => void out()}>Sign out</button></div>
      </header>
      {failed && <p className="ad-bad" role="alert">{failed}</p>}
      {cur?.problem && <p className="ad-bad" role="alert">{cur.problem}</p>}
      {cur && (
        <>
          <dl className="ad-tiles">
            <div><dt>Films on show</dt><dd>{cur.visible.toLocaleString('en')}</dd><small>of {cur.total.toLocaleString('en')} in the data</small></div>
            <div><dt>Hidden</dt><dd className={cur.hidden.length ? 'hot' : ''}>{cur.hidden.length}</dd><small>{cur.hidden.length ? 'kept out of every page' : 'nothing is held back'}</small></div>
            <div><dt>Featured</dt><dd>{cur.pins.length}</dd><small>of {cur.limits.pins} places</small></div>
            <div><dt>Rooms open</dt><dd>{open ? open.length : '–'}</dd><small>{open ? `${open.reduce((n, r) => n + r.people.length, 0)} watching together` : rooms ? 'watch together is not answering' : 'looking…'}</small></div>
          </dl>
          <nav className="ad-tabs" role="tablist" aria-label="Parts of the control room" onKeyDown={tabKeys}>
            {TABS.map(([id, name]) => <button type="button" key={id} role="tab" id={`ad-tab-${id}`} aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} aria-controls="ad-panel" onClick={() => go(id)}>{name}{id === 'hidden' && cur.hidden.length > 0 && <small>{cur.hidden.length}</small>}{id === 'rooms' && open && open.length > 0 && <small className="cool">{open.length}</small>}</button>)}
          </nav>
          <div id="ad-panel" role="tabpanel" aria-labelledby={`ad-tab-${tab}`} className="ad-panel">
            {tab === 'home' && <HomeTab cur={cur} act={act} />}
            {tab === 'catalogue' && <CatalogueTab cur={cur} act={act} />}
            {tab === 'hidden' && <HiddenTab cur={cur} act={act} />}
            {tab === 'rooms' && <RoomsTab rooms={rooms} close={closeRoom} />}
            {tab === 'site' && <SiteTab rooms={rooms} />}
            {tab === 'activity' && <ActivityTab stamp={changes} />}
          </div>
        </>
      )}
      {!cur && !failed && <p className="muted" role="status">Opening the control room…</p>}
      {toast && <p key={toast.n} className={`ad-toast${toast.bad ? ' bad' : ''}`} role={toast.bad ? 'alert' : 'status'}>{toast.text}</p>}
    </div>
  )
}
