'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { captionsAtStart, captionsOn } from '@/lib/captions'
import { clock, still, type Film } from '@/lib/film'
import { nextSize } from '@/lib/picture'
import { follow, type Room } from '@/lib/room'
import { Echoes } from './echoes'
import { MOMENT } from './scenes'
import { act, load, ready } from '@/lib/store'
import { menuKeys } from '@/lib/tab-keys'
import { Back10, Captions, Check, Full, Gear, Mini, Mute, Pause, Play, Skip10, Sound, Unfull } from './icons'

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2]
const PREFS = 'matinee-player'
interface Prefs { volume: number; muted: boolean; quality: number; captions: string; captionsOff: boolean }
const prefs = (): Prefs => {
  let saved: Partial<Prefs> = {}
  try { saved = JSON.parse(localStorage.getItem(PREFS) ?? '{}') as Partial<Prefs> } catch { /* use defaults */ }
  return { volume: typeof saved.volume === 'number' ? Math.min(1, Math.max(0, saved.volume)) : 1, muted: saved.muted === true, quality: Number(saved.quality) || 0, captions: typeof saved.captions === 'string' ? saved.captions : '', captionsOff: saved.captionsOff === true }
}
const keep = (change: Partial<Prefs>): void => { try { localStorage.setItem(PREFS, JSON.stringify({ ...prefs(), ...change })) } catch { /* private mode */ } }

/** The version to start with: the viewer's last choice, or the sharpest one that suits the screen and loads quickly. */
function pick(film: Film, wanted: number): number {
  const heights = film.video.sizes.map(([p]) => p)
  if (heights.length === 0) return 0
  if (heights.includes(wanted)) return wanted
  const limit = wanted || (window.innerWidth < 700 ? 480 : 720)
  return heights.filter((p) => p <= limit).at(-1) ?? heights[0]!
}

export function Player({ film, room, autoPlay, startAt, onEnd }: { film: Film; room?: Room; autoPlay?: boolean; startAt?: number; onEnd?: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [length, setLength] = useState(film.video.seconds)
  const [loaded, setLoaded] = useState(0)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [quality, setQuality] = useState<number | null>(null)
  const [captions, setCaptions] = useState('')
  const [menu, setMenu] = useState<'' | 'captions' | 'settings'>('')
  const [idle, setIdle] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [started, setStarted] = useState(false)
  const [hover, setHover] = useState<{ x: number; t: number } | null>(null)
  const [note, setNote] = useState('')
  const [resumed, setResumed] = useState(0)
  const [failed, setFailed] = useState(false)
  const tried = useRef(new Set<number>())   // picture sizes that have already failed to load
  const [blocked, setBlocked] = useState(false)
  const [mini, setMini] = useState(false)
  useEffect(() => { setMini(document.pictureInPictureEnabled === true) }, [])
  const [whole, setWhole] = useState(false)
  useEffect(() => {
    const look = (): void => setWhole(document.fullscreenElement !== null && document.fullscreenElement === box.current)
    document.addEventListener('fullscreenchange', look)
    return () => document.removeEventListener('fullscreenchange', look)
  }, [])
  const pending = useRef<number | null>(null)
  const roomRef = useRef(room)
  roomRef.current = room

  const src = quality === null ? null : quality === 0 ? film.video.original : film.video.sizes.find(([p]) => p === quality)?.[1] ?? film.video.original
  const tracks = film.video.subtitles

  // Start-up: remembered settings, and the place this film was left at.
  useEffect(() => {
    const p = prefs()
    setVolume(p.volume); setMuted(p.muted); tried.current.clear(); setQuality(pick(film, p.quality))
    setCaptions(captionsAtStart(tracks, p.captions, p.captionsOff))
    if (!roomRef.current) {
      let live = true
      // The place this film was left at, once it is known whose history to look in. By then somebody may have begun to watch, and is not moved.
      const resume = (): boolean => {
        const seen = load().history.find((h) => h.id === film.id)
        const v = video.current
        if (!live || !seen || seen.seconds <= 20 || seen.seconds >= seen.length * 0.94 || (v && v.currentTime > 5)) return false
        if (v?.getAttribute('src')) v.currentTime = seen.seconds; else pending.current = seen.seconds
        setResumed(seen.seconds); setTime(seen.seconds)
        return true
      }
      if (startAt !== undefined && startAt >= 0 && startAt < film.video.seconds) { pending.current = startAt; setTime(startAt) }
      else if (!resume()) void ready.then(resume)
      return () => { live = false }
    }
    return undefined
  }, [film, tracks, startAt])

  // The address names another moment while this film is already open, for example with the back button.
  useEffect(() => {
    const v = video.current
    if (!v || startAt === undefined || roomRef.current || v.readyState === 0 || Math.abs(v.currentTime - startAt) < 1) return
    v.currentTime = startAt
    v.play().catch(() => undefined)
  }, [startAt])

  // A moment picked from the scene search. The same one can be picked again after moving on, and then the address stays as it is.
  useEffect(() => {
    const go = (e: Event): void => {
      const { film: id, seconds } = (e as CustomEvent<{ film: string; seconds: number }>).detail
      const v = video.current
      if (!v || id !== film.id || roomRef.current || v.readyState === 0) return
      v.currentTime = seconds
      v.play().catch(() => undefined)
    }
    addEventListener(MOMENT, go)
    return () => removeEventListener(MOMENT, go)
  }, [film.id])

  // Changing the version keeps the place in the film.
  useEffect(() => {
    const v = video.current
    if (!v || !src) return
    const at = pending.current ?? v.currentTime
    const was = !v.paused
    pending.current = null
    setFailed(false)
    v.src = src
    if (at > 0) v.currentTime = at
    if (was || (autoPlay && !roomRef.current)) v.play().catch(() => undefined)
  }, [src, autoPlay])

  useEffect(() => { const v = video.current; if (v) { v.volume = volume; v.muted = muted } }, [volume, muted])
  // The default is set as well: a video that is loaded again goes back to that, not to the speed that was chosen.
  useEffect(() => { const v = video.current; if (v) v.defaultPlaybackRate = v.playbackRate = room ? 1 : speed }, [speed, room, src])
  useEffect(() => {
    const v = video.current
    if (!v) return
    const apply = (): void => { for (const t of Array.from(v.textTracks)) t.mode = t.language === captions ? 'showing' : 'disabled' }
    apply()
    v.textTracks.addEventListener('addtrack', apply)
    return () => v.textTracks.removeEventListener('addtrack', apply)
  }, [captions, src])

  /** Sound on or off. Turned down to nothing it would stay silent when it is switched on, so then it comes back at half. */
  const sound = useCallback((on: boolean): void => {
    setMuted(!on); keep({ muted: !on })
    if (on) setVolume((x) => { if (x > 0) return x; keep({ volume: 0.5 }); return 0.5 })
  }, [])
  const flash = useCallback((text: string): void => { setNote(text); setTimeout(() => setNote((n) => (n === text ? '' : n)), 900) }, [])
  const toggle = useCallback((): void => {
    const v = video.current
    if (!v) return
    setStarted(true)
    const r = roomRef.current
    if (r && v.ended) { r.play(0); return } // the film is over: play means watching it again, together
    if (r) { if (r.state?.playing || r.state?.holding) r.pause(v.currentTime); else r.play(v.currentTime); return }
    if (v.paused) v.play().catch(() => undefined); else v.pause()
  }, [])
  // Loading again starts a video from nothing, so the place is put back. In a room the room says where the film is.
  const again = (): void => {
    const v = video.current
    if (!v) return
    const place = v.currentTime || time
    tried.current.clear()
    setFailed(false)
    v.load()
    if (roomRef.current) return
    v.currentTime = place
    if (started) v.play().catch(() => undefined)
  }
  const seek = useCallback((to: number): void => {
    const v = video.current
    if (!v) return
    const t = Math.min(Math.max(0, to), Math.max(0, (v.duration || length) - 0.5))
    setTime(t)
    if (roomRef.current) roomRef.current.seek(t); else v.currentTime = t
  }, [length])
  const full = useCallback((): void => {
    const el = box.current as (HTMLDivElement & { webkitRequestFullscreen?: () => void }) | null
    const v = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
    if (document.fullscreenElement) void document.exitFullscreen()
    else if (el?.requestFullscreen) void el.requestFullscreen().catch(() => undefined)
    else v?.webkitEnterFullscreen?.() // iPhone only lets the video itself go full screen
  }, [])

  // Watching together: the room decides where the film is, and this keeps the video there.
  useEffect(() => {
    const v = video.current
    const s = room?.state
    if (!v || !room || !s || !src) return
    const apply = (): void => {
      const next = follow(s, room.offset, { at: v.currentTime, length: v.duration || length, paused: v.paused })
      if (next.seek !== null) v.currentTime = next.seek
      if (next.play) v.play().then(() => setBlocked(false), () => setBlocked(true))
      if (next.pause) v.pause()
    }
    apply()
    const timer = setInterval(apply, 2000)
    return () => clearInterval(timer)
  }, [room?.state, room?.offset, room, src, length])

  // The place is saved as the film plays, so it can be picked up later, here or on the home page.
  useEffect(() => {
    // Kept here because the element is gone from the ref by the time the page is left, and that is when the last save is made.
    const v = video.current
    // Opening a film and leaving again is not watching it, so a place that has not moved is not saved again.
    const before = (): number => load().history.find((h) => h.id === film.id)?.seconds ?? 0
    let last = before()
    void ready.then(() => { if (last === 0) last = before() })
    // Looking into a room for a moment must not take the place of where somebody had got to by themself. After a minute they are watching.
    let watched = 0
    const save = (): void => { if ((!roomRef.current || watched >= 12) && v && v.currentTime > 5 && v.duration && Math.abs(v.currentTime - last) >= 1) { last = v.currentTime; act.progress(film.id, Math.floor(v.currentTime), Math.floor(v.duration)) } }
    const timer = setInterval(() => { if (v && !v.paused) { watched++; save() } }, 5000)
    addEventListener('pagehide', save)
    return () => { clearInterval(timer); removeEventListener('pagehide', save); save() }
  }, [film.id])

  // Controls hide while the film plays and nothing moves.
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const wake = useCallback((): void => { setIdle(false); clearTimeout(timer.current); timer.current = setTimeout(() => setIdle(true), 2600) }, [])
  useEffect(() => () => clearTimeout(timer.current), [])

  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement
      if (e.metaKey || e.ctrlKey || e.altKey || el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return
      if (el.closest('button, a, [role=slider]') && (e.key === ' ' || e.key === 'Enter') && !el.classList.contains('p-video')) return
      const v = video.current
      if (!v) return
      const k = e.key.toLowerCase()
      const step = (by: number): void => { seek(v.currentTime + by); flash(by > 0 ? `+${by} s` : `${by} s`) }
      if (k === ' ' || k === 'k') toggle()
      else if (k === 'arrowleft') step(-5); else if (k === 'arrowright') step(5); else if (k === 'j') step(-10); else if (k === 'l') step(10)
      else if (k === 'arrowup') { setMuted(false); setVolume((x) => { const n = Math.min(1, Math.round((x + 0.1) * 10) / 10); keep({ volume: n, muted: false }); flash(`Volume ${Math.round(n * 100)}%`); return n }) }
      else if (k === 'arrowdown') setVolume((x) => { const n = Math.max(0, Math.round((x - 0.1) * 10) / 10); keep({ volume: n }); flash(`Volume ${Math.round(n * 100)}%`); return n })
      else if (k === 'm') { const silent = v.muted || v.volume === 0; sound(silent); flash(silent ? 'Sound on' : 'Muted') }
      else if (k === 'f') full()
      else if (k === 'c' && tracks.length) setCaptions((c) => { const n = c ? '' : captionsOn(tracks, prefs().captions); keep(n ? { captions: n, captionsOff: false } : { captionsOff: true }); flash(n ? 'Subtitles on' : 'Subtitles off'); return n })
      else if (/^[0-9]$/.test(k)) seek(((v.duration || length) * Number(k)) / 10)
      else if ((k === '>' || k === '<') && !roomRef.current) setSpeed((s) => { const n = SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, SPEEDS.indexOf(s) + (k === '>' ? 1 : -1)))]!; flash(`${n}×`); return n })
      else if (k === 'escape') { setMenu(''); return } else return
      e.preventDefault(); wake()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [toggle, seek, full, flash, wake, sound, tracks, length])

  // An open menu has the keyboard, beginning at the choice that is in force, and gives it back to its button when it closes.
  const opener = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    const list = menu ? box.current?.querySelector('.p-pop') : null
    ;(list?.querySelector<HTMLElement>('[aria-checked=true]') ?? list?.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true })
  }, [menu])
  const open = (e: React.MouseEvent<HTMLButtonElement>, which: 'captions' | 'settings'): void => { opener.current = e.currentTarget; setMenu(menu === which ? '' : which) }
  const shut = (): void => { setMenu(''); opener.current?.focus({ preventScroll: true }) }

  const hidden = idle && playing && !menu
  // A press outside an open menu closes the menu, and does nothing else: the film must not stop because of it.
  const closing = useRef(false)
  // On a touch screen nothing hovers, so the first tap on a playing film only brings the controls back. The next one pauses.
  const waking = useRef(false)
  const press = (e: React.PointerEvent): void => {
    closing.current = menu !== '' && !(e.target as Element).closest('.p-menu')
    if (closing.current) setMenu('')
    waking.current = e.pointerType === 'touch' && hidden
  }
  // Media keys, headphones and the lock screen: they show the film's name and picture, and work like the buttons here.
  useEffect(() => {
    const media = navigator.mediaSession
    if (!media || !started) return
    media.metadata = new MediaMetadata({ title: film.title, artist: film.directors[0] ?? '', album: `Matinee · ${film.year}`, artwork: [{ src: new URL(still({ id: film.id, seconds: film.video.seconds }, 500), location.href).href, type: 'image/jpeg' }] })
    const step = (by: number): void => { if (video.current) seek(video.current.currentTime + by) }
    const does: [MediaSessionAction, MediaSessionActionHandler][] = [
      // Headphones taken off send "pause" whether or not the film is playing, and that must never start it.
      ['play', () => { if (video.current?.paused) toggle() }], ['pause', () => { if (!video.current?.paused || roomRef.current?.state?.holding) toggle() }], ['seekbackward', (d) => step(-(d.seekOffset ?? 10))], ['seekforward', (d) => step(d.seekOffset ?? 10)], ['seekto', (d) => { if (d.seekTime !== undefined) seek(d.seekTime) }],
    ]
    const set = (action: MediaSessionAction, act: MediaSessionActionHandler | null): void => { try { media.setActionHandler(action, act) } catch { /* this browser does not know this key */ } }
    for (const [action, act] of does) set(action, act)
    return () => { media.metadata = null; for (const [action] of does) set(action, null) }
  }, [film, started, toggle, seek])

  const at = (e: React.PointerEvent): { x: number; t: number } => {
    const r = bar.current!.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    return { x, t: x * length }
  }
  const held = room?.state?.holding
  const names = room?.people.filter((p) => !p.ready).map((p) => p.name) ?? []

  return (
    <div ref={box} className={`player${hidden ? ' idle' : ''}`} onPointerDownCapture={press} onKeyDownCapture={wake} onFocus={wake} onPointerMove={wake} onPointerLeave={() => playing && setIdle(true)}>
      <video ref={video} className="p-video" playsInline preload="metadata" poster={still({ id: film.id, seconds: film.video.seconds }, 1280)} tabIndex={-1}
        onClick={() => { if (!closing.current && !waking.current) toggle(); wake() }} onDoubleClick={full}
        onPlay={() => { setPlaying(true); setStarted(true); wake() }} onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => { if (Number.isFinite(e.currentTarget.duration)) setLength(e.currentTarget.duration) }}
        onProgress={(e) => { const b = e.currentTarget.buffered; const t = e.currentTarget.currentTime; for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 1 && b.end(i) >= t) setLoaded(b.end(i)) }}
        onWaiting={() => { setWaiting(true); room?.stalled() }} onCanPlay={() => { setWaiting(false); room?.ready() }} onPlaying={() => { setWaiting(false); room?.ready() }}
        onEnded={() => { act.progress(film.id, Math.floor(length), Math.floor(length)); onEnd?.() }}
        onError={() => { if (quality !== null && quality !== 0) { tried.current.add(quality); const next = nextSize(film.video.sizes, tried.current); if (next !== null) { pending.current = video.current?.currentTime ?? null; setQuality(next); return } } setFailed(true) }}>
        {tracks.map((t) => <track key={t.lang} kind="subtitles" src={`/api/subtitles?film=${film.id}&lang=${encodeURIComponent(t.lang)}`} srcLang={t.lang} label={t.label} />)}
      </video>

      <Echoes film={film.id} time={time} length={length} playing={playing} room={room} />
      {!started && !room && <button type="button" className="p-big" onClick={toggle} aria-label={`Play ${film.title}`}><Play width={38} height={38} /></button>}
      {waiting && started && !failed && <div className="p-spin" role="status" aria-label="Loading" />}
      {note && <div className="p-note" aria-live="polite">{note}</div>}
      {failed && <div className="p-msg"><b>This film could not be loaded.</b><span>Wikimedia may be busy. </span><button type="button" className="btn small" onClick={again}>Try again</button></div>}
      {held && <div className="p-hold" role="status">Waiting for {names.length ? names.join(' and ') : 'everyone'} to load…</div>}
      {blocked && <button type="button" className="p-msg p-join" onClick={() => video.current?.play().then(() => setBlocked(false), () => undefined)}><b>Click to join the film</b><span>Your browser needs one click before it plays sound.</span></button>}
      {resumed > 0 && !started && <div className="p-resume">Picks up at {clock(resumed)} <button type="button" onClick={() => { setResumed(0); setTime(0); if (video.current) video.current.currentTime = 0 }}>Start from the beginning</button></div>}

      <div className="p-controls" onClick={(e) => e.stopPropagation()}>
        <div ref={bar} className="p-bar" role="slider" tabIndex={0} aria-label="Position in the film" aria-valuemin={0} aria-valuemax={Math.round(length)} aria-valuenow={Math.round(time)} aria-valuetext={`${clock(time)} of ${clock(length)}`}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); seek(at(e).t) }} onPointerMove={(e) => { const p = at(e); setHover(p); if (e.buttons === 1) seek(p.t) }} onPointerLeave={() => setHover(null)}
          onKeyDown={(e) => { const to = { Home: 0, End: length, PageUp: time + 60, PageDown: time - 60 }[e.key]; if (to !== undefined) { e.preventDefault(); seek(to) } }}>
          <i className="p-loaded" style={{ width: `${(loaded / length) * 100}%` }} />
          <i className="p-played" style={{ width: `${(time / length) * 100}%` }} />
          <i className="p-knob" style={{ left: `${(time / length) * 100}%` }} />
          {hover && <span className="p-tip" style={{ left: `${hover.x * 100}%` }}>{clock(hover.t)}</span>}
        </div>
        <div className="p-row">
          <button type="button" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause /> : <Play />}</button>
          <button type="button" onClick={() => seek(time - 10)} aria-label="Back 10 seconds"><Back10 /></button>
          <button type="button" onClick={() => seek(time + 10)} aria-label="Forward 10 seconds"><Skip10 /></button>
          <span className="p-vol">
            <button type="button" onClick={() => sound(muted || volume === 0)} aria-label={muted || volume === 0 ? 'Turn sound on' : 'Mute'}>{muted || volume === 0 ? <Mute /> : <Sound />}</button>
            <input type="range" min="0" max="1" step="0.05" value={muted ? 0 : volume} aria-label="Volume" onChange={(e) => { const n = Number(e.target.value); setVolume(n); setMuted(n === 0); keep({ volume: n, muted: n === 0 }) }} />
          </span>
          <span className="p-time">{clock(time)} <i>/ {clock(length)}</i></span>
          {film.silent && <span className="p-tag">Silent film</span>}
          <span className="p-gap" />
          {tracks.length > 0 && (
            <span className="p-menu">
              <button type="button" onClick={(e) => open(e, 'captions')} aria-label="Subtitles" aria-haspopup="menu" aria-expanded={menu === 'captions'} className={captions ? 'on' : ''}><Captions /></button>
              {menu === 'captions' && (
                <div className="p-pop" role="menu" aria-label="Subtitles" onKeyDown={(e) => menuKeys(e, shut)}>
                  <b>Subtitles</b>
                  {[{ lang: '', label: 'Off' }, ...tracks].map((t) => <button type="button" role="menuitemradio" aria-checked={captions === t.lang} key={t.lang} onClick={() => { setCaptions(t.lang); keep(t.lang ? { captions: t.lang, captionsOff: false } : { captionsOff: true }); shut() }}>{t.label}{captions === t.lang && <Check width={16} height={16} />}</button>)}
                </div>
              )}
            </span>
          )}
          <span className="p-menu">
            <button type="button" onClick={(e) => open(e, 'settings')} aria-label="Speed and picture quality" aria-haspopup="menu" aria-expanded={menu === 'settings'}><Gear /></button>
            {menu === 'settings' && (
              <div className="p-pop two" role="menu" aria-label="Speed and picture quality" onKeyDown={(e) => menuKeys(e, shut)}>
                {!room && <div><b>Speed</b>{SPEEDS.map((s) => <button type="button" role="menuitemradio" aria-checked={speed === s} key={s} onClick={() => setSpeed(s)}>{s === 1 ? 'Normal' : `${s}×`}{speed === s && <Check width={16} height={16} />}</button>)}</div>}
                <div><b>Picture</b>{[...film.video.sizes.map(([p]) => p).reverse(), ...(film.video.original ? [0] : [])].map((p) => <button type="button" role="menuitemradio" aria-checked={quality === p} key={p} onClick={() => { pending.current = video.current?.currentTime ?? null; tried.current.clear(); setQuality(p); keep({ quality: p }); shut() }}>{p === 0 ? 'Original' : `${p}p`}{quality === p && <Check width={16} height={16} />}</button>)}</div>
              </div>
            )}
          </span>
          {mini && <button type="button" className="p-wide" aria-label="Play in a small window" onClick={() => { if (document.pictureInPictureElement) void document.exitPictureInPicture(); else void video.current?.requestPictureInPicture().catch(() => undefined) }}><Mini /></button>}
          <button type="button" onClick={full} aria-label={whole ? 'Leave full screen' : 'Full screen'}>{whole ? <Unfull /> : <Full />}</button>
        </div>
      </div>
    </div>
  )
}
