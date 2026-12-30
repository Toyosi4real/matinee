'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { calm } from '@/lib/motion'
import { image, type Title } from '@/lib/titles'
import { Close, Play } from './icons'

export interface NewFeature { title: Title; trailer: string | null; genres: string[] }

/** The opening screen: this week's most talked-about new films, each with its trailer one click away. */
export function NewHero({ features }: { features: NewFeature[] }) {
  const [at, setAt] = useState(0)
  const [hold, setHold] = useState(false)
  const [playing, setPlaying] = useState(false)
  const { title, trailer, genres } = features[at]!
  useEffect(() => {
    if (hold || playing || calm()) return
    const next = setTimeout(() => setAt((n) => (n + 1) % features.length), 9000)
    return () => clearTimeout(next)
  }, [at, hold, playing, features.length])
  useEffect(() => {
    if (!playing) return
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') setPlaying(false) }
    addEventListener('keydown', esc)
    document.body.style.overflow = 'hidden'
    return () => { removeEventListener('keydown', esc); document.body.style.overflow = '' }
  }, [playing])
  return (
    <section className="hero new" onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)} aria-roledescription="carousel" aria-label="New films this week">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <div className="hero-pic" key={title.id}>{title.backdrop && <img src={image(title.backdrop, 'w1280')} alt="" fetchPriority={at === 0 ? 'high' : 'auto'} />}</div>
      <div className="hero-text wrap" key={`t${title.id}`}>
        <p className="eyebrow">New this week{genres.length > 0 && ` · ${genres.slice(0, 3).join(' · ')}`}</p>
        <h1 className="display" style={{ '--fit': title.name.length > 34 ? 0.5 : title.name.length > 22 ? 0.64 : title.name.length > 14 ? 0.82 : 1 } as React.CSSProperties}>{title.name}</h1>
        <p className="hero-facts">{[title.year, title.votes >= 20 && `★ ${title.rating.toFixed(1)}`, `No. ${at + 1} in the world this week`].filter(Boolean).join('  ·  ')}</p>
        <p className="hero-sum">{title.overview}</p>
        <div className="hero-go">
          {trailer && <button type="button" className="btn main" onClick={() => setPlaying(true)}><Play width={18} height={18} />Watch the trailer</button>}
          <Link href={`/title/${title.type}/${title.id}#sources`} className={`btn ${trailer ? 'glass' : 'main'}`}>Where to watch</Link>
          <Link href={`/title/${title.type}/${title.id}`} className="btn glass">Details</Link>
        </div>
      </div>
      <div className="hero-dots wrap">{features.map((f, i) => <button type="button" key={f.title.id} aria-label={`Show ${f.title.name}`} aria-current={i === at} onClick={() => setAt(i)}><i /></button>)}</div>
      {playing && trailer && (
        <div className="modal" role="dialog" aria-modal="true" aria-label={`Trailer for ${title.name}`} onClick={() => setPlaying(false)}>
          <div onClick={(e) => e.stopPropagation()}>
            <iframe src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(trailer)}?autoplay=1&rel=0`} title={`Trailer for ${title.name}`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
            <button type="button" className="round" onClick={() => setPlaying(false)} aria-label="Close the trailer" autoFocus><Close /></button>
          </div>
        </div>
      )}
    </section>
  )
}
