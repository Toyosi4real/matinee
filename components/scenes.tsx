'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { clock } from '@/lib/film'
import { marked, type Scene } from '@/lib/scenes'
import { Play, Search } from './icons'

/** Said when a moment is picked. The address does not change when the same one is picked twice, so a player that is already open listens for this. */
export const MOMENT = 'matinee:moment'

/** One moment of a film: what is said, and a way straight to it. */
export function SceneLine({ scene, title, q = '' }: { scene: Scene; title?: string; q?: string }) {
  return (
    <Link href={`/film/${scene.film}?t=${scene.seconds}&play=1`} className="scene" onClick={() => dispatchEvent(new CustomEvent(MOMENT, { detail: { film: scene.film, seconds: scene.seconds } }))}>
      <span className="scene-go"><Play width={16} height={16} /><time>{clock(scene.seconds)}</time></span>
      <span className="scene-said">{scene.before && <small>{scene.before}</small>}<q>{marked(scene.text, q).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text))}</q>{scene.after && <small>{scene.after}</small>}</span>
      {title && <b>{title}</b>}
    </Link>
  )
}

/** Search inside one film: type a few words that are said, and jump to the second they are said at. */
export function SceneSearch({ film }: { film: string }) {
  const [q, setQ] = useState('')
  const [scenes, setScenes] = useState<Scene[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setFailed(false)
    if (q.trim().length < 3) { setScenes(null); return }
    const stop = new AbortController()
    const wait = setTimeout(() => {
      fetch(`/api/scenes?film=${encodeURIComponent(film)}&q=${encodeURIComponent(q)}`, { signal: stop.signal })
        .then((r) => { if (!r.ok) throw new Error('The search could not be done'); return r.json() })
        .then((d: { scenes: Scene[] }) => setScenes(d.scenes), () => { if (!stop.signal.aborted) { setScenes(null); setFailed(true) } })
    }, 180)
    return () => { clearTimeout(wait); stop.abort() }
  }, [q, film])
  return (
    <section className="scene-search">
      <h2 className="sub">Find a moment</h2>
      <label className="scene-box"><Search width={18} height={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type something that is said in this film" aria-label="Search inside this film" maxLength={120} /></label>
      {failed && <p className="muted" role="status">The search did not answer. Check your connection and type again.</p>}
      <span className="unseen" role="status">{scenes && (scenes.length === 0 ? 'Nobody says that in this film' : `${scenes.length} ${scenes.length === 1 ? 'moment' : 'moments'}`)}</span>
      {scenes && (scenes.length === 0 ? <p className="muted" aria-hidden="true">Nobody says that in this film.</p> : <div className="scenes">{scenes.map((s) => <SceneLine key={s.seconds} scene={s} q={q} />)}</div>)}
    </section>
  )
}
