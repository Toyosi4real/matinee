'use client'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { COMMONS, moment, runtime, type Card } from '@/lib/film'
import { calm } from '@/lib/motion'
import { Play, Mute, Sound } from './icons'
import { Still } from './still'

export interface Feature { film: Card; summary: string; genre: string }

/** The opening screen: a few celebrated films, each with a moving glimpse of itself. */
export function Hero({ features }: { features: Feature[] }) {
  const [at, setAt] = useState(0)
  const [moving, setMoving] = useState(false)
  const [sound, setSound] = useState(false)
  const [hold, setHold] = useState(false)
  // Somebody who picked one wants to look at it, so the films stop changing by themselves. On a phone this is the way to make them stand still.
  const [chosen, setChosen] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const [seen, setSeen] = useState(true)
  const { film, summary, genre } = features[at]!

  useEffect(() => {
    setMoving(false)
    if (hold || chosen || !seen || calm()) return
    const next = setTimeout(() => setAt((n) => (n + 1) % features.length), 16000)
    return () => clearTimeout(next)
  }, [at, hold, chosen, seen, features.length])
  // A glimpse of the film itself, on screens wide enough to enjoy it and for people who have not asked for less motion.
  const [able, setAble] = useState(false)
  useEffect(() => { setAble(innerWidth > 760 && !calm()) }, [])
  const glimpse = able && film.clip
  // Further down the page nobody sees it, so it need not play, be heard or be downloaded.
  const stage = useRef<HTMLElement>(null)
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => setSeen(e!.isIntersecting), { threshold: 0.1 })
    watch.observe(stage.current!)
    return () => watch.disconnect()
  }, [])
  useEffect(() => { const v = video.current; if (!v) return; if (seen) v.play().catch(() => undefined); else v.pause() }, [seen, film.id, glimpse])

  return (
    <section className="hero" ref={stage} onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)} aria-roledescription="carousel" aria-label="Featured films">
      <div className="hero-pic" key={film.id}>
        <Still film={film} width={1280} eager />
        {glimpse && <video ref={video} src={`${COMMONS}${film.clip}#t=${moment(film.seconds, 0.3)}`} muted={!sound} autoPlay playsInline loop className={moving ? 'in' : ''} onPlaying={() => setMoving(true)} />}
      </div>
      <div className="hero-text wrap" key={`t${film.id}`}>
        <p className="eyebrow">Free to watch · {genre}</p>
        <h1 className="display" style={{ '--fit': film.title.length > 34 ? 0.5 : film.title.length > 22 ? 0.64 : film.title.length > 14 ? 0.82 : 1 } as React.CSSProperties}>{film.title}</h1>
        <p className="hero-facts">{[film.year, runtime(film.minutes), film.directors[0] && `Directed by ${film.directors[0]}`, film.silent && 'Silent'].filter(Boolean).join('  ·  ')}</p>
        <p className="hero-sum">{summary}</p>
        <div className="hero-go">
          <Link href={`/film/${film.id}?play=1`} className="btn main"><Play width={18} height={18} />Watch now</Link>
          <Link href={`/film/${film.id}`} className="btn glass">About the film</Link>
          {moving && !film.silent && <button type="button" className="btn glass icon" onClick={() => setSound(!sound)} aria-label={sound ? 'Mute the preview' : 'Hear the preview'}>{sound ? <Sound /> : <Mute />}</button>}
        </div>
      </div>
      <div className="hero-dots wrap">
        {features.map((f, i) => <button type="button" key={f.film.id} aria-label={`Show ${f.film.title}`} aria-current={i === at} onClick={() => { setAt(i); setChosen(true) }}><i /></button>)}
      </div>
    </section>
  )
}
