'use client'
import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { TrailerItem } from '@/app/api/trailers/route'
import { useCatalogue } from '@/lib/cards'
import { COMMONS, moment, runtime, type Card } from '@/lib/film'
import { calm } from '@/lib/motion'
import { namer } from '@/lib/names'
import { tabKeys } from '@/lib/tab-keys'
import { act, useSaved } from '@/lib/store'
import { Check, Clock, Down, Mute, Pause, Play, Sound, Up } from './icons'
import { Still } from './still'

const noise = (id: string, seed: number): number => { let h = seed; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); return (h ^ (h >>> 13)) >>> 0 }

function Slide({ film, on, near, sound, genre, part, paused, onPause, onSound }: { film: Card; on: boolean; near: boolean; sound: boolean; genre?: string; part: number; paused: boolean; onPause: () => void; onSound: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(false)
  const saved = useSaved()
  useEffect(() => {
    const v = video.current
    if (!v) return
    if (on && !paused) v.play().catch(() => undefined); else v.pause()
  }, [on, paused, near])
  const liked = saved.liked.includes(film.id)
  const later = saved.later.includes(film.id)
  return (
    <article className="slide" data-id={film.id} aria-label={film.title}>
      <div className="slide-pic" onClick={onPause}>
        <Still film={film} width={960} eager={near} />
        {near && film.clip && <video ref={video} src={`${COMMONS}${film.clip}#t=${moment(film.seconds, part)}`} muted={!sound || film.silent} playsInline loop preload={on ? 'auto' : 'metadata'} className={ready ? 'in' : ''} onPlaying={() => setReady(true)} />}
        {on && paused && <i className="slide-paused"><Play width={34} height={34} /></i>}
      </div>
      <div className="slide-text">
        <p className="eyebrow">{[genre, film.silent ? 'Silent' : null].filter(Boolean).join(' · ') || 'Free film'}</p>
        <h2 className="display">{film.title}</h2>
        <p>{[film.year, runtime(film.minutes), film.directors[0]].filter(Boolean).join(' · ')}</p>
        <Link href={`/film/${film.id}?play=1`} className="btn main small"><Play width={16} height={16} />Watch the whole film</Link>
      </div>
      <div className="slide-side">
        <button type="button" aria-pressed={liked} onClick={() => act.like(film.id)} aria-label={liked ? 'Liked' : 'Like'}><Up /><span>Like</span></button>
        <button type="button" aria-pressed={later} onClick={() => act.later(film.id)} aria-label="Watch later">{later ? <Check /> : <Clock />}<span>Later</span></button>
        {/* The buttons beside the feed need a wide screen. On a phone this is the only way to hear a moment. */}
        {!film.silent && <button type="button" className="slide-sound" aria-pressed={sound} onClick={onSound} aria-label={sound ? 'Mute' : 'Turn sound on'}>{sound ? <Sound /> : <Mute />}<span>Sound</span></button>}
      </div>
    </article>
  )
}

export function Moments({ trailers }: { trailers: boolean }) {
  const { data, failed, retry } = useCatalogue()
  const [tab, setTab] = useState<'films' | 'trailers'>('films')
  const [seed, setSeed] = useState(0)
  const [at, setAt] = useState(0)
  const [sound, setSound] = useState(false)
  // Only the moment on screen can be paused, and moving on starts the next one.
  const [paused, setPaused] = useState(false)
  useEffect(() => { setPaused(false) }, [at, tab])
  const [clips, setClips] = useState<TrailerItem[] | null>(null)
  const [lost, setLost] = useState(false)
  const feed = useRef<HTMLDivElement>(null)
  useEffect(() => { setSeed(Math.floor(Math.random() * 1e9) + 1) }, [])
  useEffect(() => {
    if (tab !== 'trailers' || clips || lost) return
    let live = true
    fetch('/api/trailers').then((r) => { if (!r.ok) throw new Error('No trailers'); return r.json() }).then((d: TrailerItem[]) => live && setClips(d), () => live && setLost(true))
    return () => { live = false }
  }, [tab, clips, lost])
  // Well-known films with a good picture, in a different order every visit.
  const films = useMemo(() => (data && seed ? data.films.filter((f) => f.clip && f.minutes >= 8 && f.fame >= 4).slice(0, 700).sort((a, b) => noise(a.id, seed) - noise(b.id, seed)).slice(0, 60) : []), [data, seed])
  const count = tab === 'films' ? films.length : clips?.length ?? 0

  useEffect(() => {
    const el = feed.current
    if (!el) return
    const watch = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) setAt(Number((e.target as HTMLElement).dataset.n)) }, { root: el, threshold: 0.6 })
    el.querySelectorAll('[data-n]').forEach((s) => watch.observe(s))
    return () => watch.disconnect()
  }, [count, tab])
  useEffect(() => { setAt(0); feed.current?.scrollTo({ top: 0 }) }, [tab])
  const go = (by: number): void => { feed.current?.querySelector(`[data-n="${Math.min(count - 1, Math.max(0, at + by))}"]`)?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' }) }
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      // With Cmd, Ctrl or Alt these letters belong to the browser: Cmd+M must not also turn the sound on.
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) return
      if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); go(1) }
      if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); go(-1) }
      if (e.key === 'm') setSound((s) => !s)
      // A button or link that has the focus keeps Space for itself.
      if (e.key === ' ' && tab === 'films' && !(e.target instanceof HTMLElement && e.target.closest('button, a'))) { e.preventDefault(); setPaused((p) => !p) }
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })
  const name = data ? namer(data.tree) : null
  return (
    <div className="moments">
      <div className="moments-tabs" role="tablist" aria-label="What to flick through" onKeyDown={tabKeys}>
        <button type="button" role="tab" aria-selected={tab === 'films'} tabIndex={tab === 'films' ? 0 : -1} onClick={() => setTab('films')}>From the films</button>
        {trailers && <button type="button" role="tab" aria-selected={tab === 'trailers'} tabIndex={tab === 'trailers' ? 0 : -1} onClick={() => setTab('trailers')}>New trailers</button>}
      </div>
      <div className="moments-feed" ref={feed}>
        {failed && <div className="slide msg"><p>The films could not be loaded.</p><button type="button" className="btn main" onClick={retry}>Try again</button></div>}
        {tab === 'films' && !failed && films.length === 0 && <div className="slide msg" role="status"><p>Finding moments…</p></div>}
        {tab === 'films' && films.map((f, i) => <div key={f.id} data-n={i} className="slide-wrap"><Slide film={f} on={i === at} near={Math.abs(i - at) <= 1} sound={sound} paused={i === at && paused} onPause={() => setPaused((p) => !p)} onSound={() => setSound((x) => !x)} genre={f.genres[0] && name ? name('genre', f.genres[0]) : undefined} part={0.25 + (noise(f.id, 7) % 40) / 100} /></div>)}
        {tab === 'trailers' && lost && <div className="slide msg"><p>This week’s trailers could not be loaded.</p><button type="button" className="btn main" onClick={() => setLost(false)}>Try again</button></div>}
        {tab === 'trailers' && clips === null && !lost && <div className="slide msg" role="status"><p>Finding this week’s trailers…</p></div>}
        {tab === 'trailers' && clips?.length === 0 && <div className="slide msg"><p>There are no new trailers this week.</p></div>}
        {tab === 'trailers' && clips?.map((c, i) => (
          <div key={c.id} data-n={i} className="slide-wrap">
            <article className="slide trailer-slide" aria-label={c.name}>
              <div className="slide-frame">
                {i === at ? <iframe src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(c.key)}?autoplay=1&mute=${sound ? 0 : 1}&rel=0&playsinline=1`} title={`Trailer for ${c.name}`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
                  : <img src={`https://i.ytimg.com/vi/${encodeURIComponent(c.key)}/hqdefault.jpg`} alt="" loading="lazy" />}
              </div>
              <div className="slide-text">
                <p className="eyebrow">Official trailer</p><h2 className="display">{c.name}</h2><p className="clamp">{c.overview}</p>
                <Link href={`/title/${c.type}/${c.id}`} className="btn main small">Cast and where to watch</Link>
              </div>
            </article>
          </div>
        ))}
      </div>
      <div className="moments-nav">
        {tab === 'films' && <button type="button" onClick={() => setPaused(!paused)} aria-label={paused ? 'Play' : 'Pause'}>{paused ? <Play /> : <Pause />}</button>}
        <button type="button" onClick={() => setSound(!sound)} aria-label={sound ? 'Mute' : 'Turn sound on'} aria-pressed={sound}>{sound ? <Sound /> : <Mute />}</button>
        <button type="button" onClick={() => go(-1)} aria-label="Previous" disabled={at === 0}><Down style={{ transform: 'rotate(180deg)' }} /></button>
        <button type="button" onClick={() => go(1)} aria-label="Next" disabled={at >= count - 1}><Down /></button>
      </div>
    </div>
  )
}
