'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { clock } from '@/lib/film'
import { marked, type Scene } from '@/lib/scenes'
import { Play, Search } from './icons'

/** One moment of a film: what is said, and a way straight to it. */
export function SceneLine({ scene, title, q = '' }: { scene: Scene; title?: string; q?: string }) {
  return (
    <Link href={`/film/${scene.film}?t=${scene.seconds}&play=1`} className="scene">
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
  useEffect(() => {
    if (q.trim().length < 3) { setScenes(null); return }
    const stop = new AbortController()
    const wait = setTimeout(() => {
      fetch(`/api/scenes?film=${encodeURIComponent(film)}&q=${encodeURIComponent(q)}`, { signal: stop.signal }).then((r) => r.json()).then((d: { scenes: Scene[] }) => setScenes(d.scenes), () => undefined)
    }, 180)
    return () => { clearTimeout(wait); stop.abort() }
  }, [q, film])
  return (
    <section className="scene-search">
      <h2 className="sub">Find a moment</h2>
      <label className="scene-box"><Search width={18} height={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type something that is said in this film" aria-label="Search inside this film" maxLength={120} /></label>
      {scenes && (scenes.length === 0 ? <p className="muted">Nobody says that in this film.</p> : <div className="scenes">{scenes.map((s) => <SceneLine key={s.seconds} scene={s} q={q} />)}</div>)}
    </section>
  )
}
