'use client'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { score } from '@/lib/browse'
import { loadCatalogue, type Catalogue } from '@/lib/cards'
import { ROOMS } from '@/lib/room'
import { useWho } from '@/lib/store'
import { Close, Grid, Home, Mic, Moon, Person, Reel, Saved, Search, Shelf, Star, Sun } from './icons'
import { Still } from './still'

const NAV = [
  { href: '/', name: 'Home', icon: Home }, { href: '/browse', name: 'Free films', icon: Grid }, { href: '/tonight', name: 'Tonight', icon: Moon }, { href: '/categories', name: 'Categories', icon: Shelf },
  { href: '/new', name: 'New and TV', icon: Star }, { href: '/moments', name: 'Moments', icon: Reel }, { href: '/library', name: 'My library', icon: Saved },
]
const active = (path: string, href: string): boolean => (href === '/' ? path === '/' : path.startsWith(href))

interface Listener { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void; onend: () => void; onerror: (e: { error: string }) => void; start: () => void; stop: () => void }

function SearchBox() {
  const router = useRouter()
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<Catalogue | null>(null)
  const [at, setAt] = useState(-1)
  const [listening, setListening] = useState(false)
  const [canListen, setCanListen] = useState(false)
  const [deaf, setDeaf] = useState('')
  useEffect(() => { if (!deaf) return; const t = setTimeout(() => setDeaf(''), 6000); return () => clearTimeout(t) }, [deaf])
  const box = useRef<HTMLFormElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const ear = useRef<Listener | null>(null)
  const path = usePathname()

  useEffect(() => { setCanListen('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) }, [])
  useEffect(() => { setOpen(false) }, [path])
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))
      if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) { e.preventDefault(); input.current?.focus() }
    }
    const away = (e: PointerEvent): void => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    addEventListener('keydown', key); addEventListener('pointerdown', away)
    return () => { removeEventListener('keydown', key); removeEventListener('pointerdown', away) }
  }, [])

  const found = data && text.trim().length > 1
    ? data.films.map((f) => ({ f, s: score(f, text) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 6).map((x) => x.f) : []
  const none = data !== null && text.trim().length > 1 && found.length === 0
  const go = (q: string): void => { if (q.trim()) { setOpen(false); input.current?.blur(); router.push(`/search?q=${encodeURIComponent(q.trim())}`) } }

  const listen = (): void => {
    if (listening) { ear.current?.stop(); return }
    const Make = (window as unknown as Record<string, new () => Listener>).SpeechRecognition ?? (window as unknown as Record<string, new () => Listener>).webkitSpeechRecognition
    if (!Make) return
    const r = new Make()
    r.lang = navigator.language; r.interimResults = true
    r.onresult = (e) => {
      const said = Array.from(e.results).map((x) => x[0]!.transcript).join(' ').replace(/[.?!]$/, '')
      setText(said); setOpen(true); setAt(-1)
      if (e.results[e.results.length - 1]!.isFinal) go(said)
    }
    r.onend = () => setListening(false)
    r.onerror = ({ error }) => {
      setListening(false)
      if (error !== 'aborted') setDeaf(error === 'not-allowed' || error === 'service-not-allowed' ? 'Matinee may not use the microphone. Allow it in the browser’s settings for this site.' : error === 'audio-capture' ? 'No microphone was found.' : error === 'no-speech' ? 'Nothing was heard. Try again a little closer.' : 'Searching by voice did not work just now. Type instead.')
    }
    ear.current = r
    setDeaf('')
    try { r.start(); setListening(true); void loadCatalogue().then(setData, () => undefined) } catch { setListening(false) }
  }

  return (
    <form className="search" ref={box} role="search" onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false) }} onSubmit={(e) => { e.preventDefault(); const pick = open ? found[at] : undefined; if (pick) { setOpen(false); input.current?.blur(); router.push(`/film/${pick.id}`) } else go(text) }}>
      <Search width={17} height={17} />
      <input ref={input} value={text} placeholder={listening ? 'Listening…' : 'Search films, people, genres'} aria-label="Search" autoComplete="off" spellCheck={false}
        role="combobox" aria-expanded={open && found.length > 0} aria-controls="search-found" aria-autocomplete="list" aria-activedescendant={open && found[at] ? `search-${at}` : undefined}
        onFocus={() => { setOpen(true); void loadCatalogue().then(setData, () => undefined) }}
        onChange={(e) => { setText(e.target.value); setOpen(true); setAt(-1) }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { setOpen(false); e.currentTarget.blur() }
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setAt((n) => Math.min(found.length - 1, n + 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setAt((n) => Math.max(-1, n - 1)) }
        }} />
      {text && <button type="button" className="search-x" aria-label="Clear search" onClick={() => { setText(''); input.current?.focus() }}><Close width={15} height={15} /></button>}
      {canListen && <button type="button" className={`search-mic${listening ? ' on' : ''}`} aria-label={listening ? 'Stop listening' : 'Search by voice'} aria-pressed={listening} onClick={listen}><Mic width={17} height={17} /></button>}
      {!text && !listening && <kbd>/</kbd>}
      <span className="unseen" role="status">{open && data && text.trim().length > 1 ? (none ? 'No free film matches' : `${found.length} ${found.length === 1 ? 'suggestion' : 'suggestions'}`) : ''}</span>
      <span className="unseen" role="alert">{deaf}</span>
      {deaf && !(open && (found.length > 0 || none)) && <div className="search-drop" aria-hidden="true"><p className="search-deaf">{deaf}</p></div>}
      {open && (found.length > 0 || none) && (
        <div className="search-drop">
          {none && <p>No free film matches. New films, people and lines said on screen may.</p>}
          <div id="search-found" role="listbox" aria-label="Suggested films">
            {found.map((f, i) => (
              <Link key={f.id} id={`search-${i}`} role="option" aria-selected={i === at} href={`/film/${f.id}`} className={i === at ? 'at' : ''} onClick={() => setOpen(false)}>
                <span className="search-pic"><Still film={f} width={330} eager /></span>
                <span><b>{f.title}</b><small>{[f.year, f.directors[0]].filter(Boolean).join(' · ')}</small></span>
              </Link>
            ))}
          </div>
          <button type="button" className="search-all" onClick={() => go(text)}>See everything for “{text.trim()}”</button>
        </div>
      )}
    </form>
  )
}

/** The colour a phone's browser gives its own bars. It goes with the theme that is chosen here, which need not be the one of the device. */
const tint = (): void => { const c = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); document.querySelectorAll('meta[name=theme-color]').forEach((m) => m.setAttribute('content', c)) }

function Theme() {
  const path = usePathname()
  useEffect(tint, [path])
  const flip = (): void => {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'
    document.documentElement.dataset.theme = next
    tint()
    try { localStorage.setItem('matinee-theme', next) } catch { /* private mode */ }
  }
  return <button type="button" className="round" onClick={flip} aria-label="Switch between light and dark"><Sun /></button>
}

/** Until it is known who is here, the button keeps its place but is not shown: "Sign in" must not flash at somebody who is signed in. */
function Me() {
  const { state, account } = useWho()
  const path = usePathname()
  if (account) return <Link href="/account" className="me" aria-label={`Your account, ${account.name}`} title={account.name} aria-current={path === '/account' ? 'page' : undefined}>{[...account.name][0]!.toUpperCase()}</Link>
  return <Link href="/sign-in" className={`me-in${state === 'asking' ? ' wait' : ''}`} aria-current={path === '/sign-in' ? 'page' : undefined}><Person width={18} height={18} /><span>Sign in</span></Link>
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname()
  const bare = path.startsWith('/moments')
  const [down, setDown] = useState(false)
  useEffect(() => {
    const look = (): void => setDown(scrollY > 60)
    look()
    addEventListener('scroll', look, { passive: true })
    return () => removeEventListener('scroll', look)
  }, [path])
  return (
    <>
      <a href="#main" className="skip">Skip to content</a>
      <header className={`top${bare ? ' over' : ''}${down ? ' down' : ''}`}>
        <Link href="/" className="logo" aria-label="Matinee, home"><i /><span>Matinee</span></Link>
        <nav aria-label="Main">
          {NAV.slice(1).map((n) => <Link key={n.href} href={n.href} aria-current={active(path, n.href) ? 'page' : undefined}>{n.name}</Link>)}
        </nav>
        <SearchBox />
        <Theme />
        <Me />
      </header>
      <main id="main">{children}</main>
      {!bare && (
        <footer className="foot">
          <p><b>Every film here is free to show.</b> The films are hosted by <a href="https://commons.wikimedia.org" rel="noreferrer">Wikimedia Commons</a>, which checks the copyright of each one. Film facts come from <a href="https://www.wikidata.org" rel="noreferrer">Wikidata</a> and summaries from <a href="https://en.wikipedia.org" rel="noreferrer">Wikipedia</a> (CC BY-SA 4.0).</p>
          {ROOMS && <p>Were you given a room code? <Link href="/room">Join a room</Link> and watch together.</p>}
          <p>Information about <Link href="/new">new films and television</Link> is supplied by <a href="https://www.themoviedb.org" rel="noreferrer">TMDB</a>. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
        </footer>
      )}
      <nav className="tabs" aria-label="Main">
        {NAV.filter((n) => n.href !== '/new').map((n) => <Link key={n.href} href={n.href} aria-current={active(path, n.href) ? 'page' : undefined}><n.icon /><span>{n.name.replace('Free films', 'Films').replace('My library', 'Library')}</span></Link>)}
      </nav>
    </>
  )
}
