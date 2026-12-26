'use client'
import { useEffect, useRef, useState } from 'react'
import { still, type Card } from '@/lib/film'
import { inks, lines } from '@/lib/poster'

type Pictured = Pick<Card, 'id' | 'title' | 'year' | 'genres' | 'seconds' | 'directors'>

/** A drawn poster in the film's colours, with a frame of the film laid over it as soon as one is ready. */
const WAITS = [2500, 6000, 15000, 40000]

export function Still({ film, width = 500, eager }: { film: Pictured; width?: 330 | 500 | 960 | 1280; eager?: boolean }) {
  const [shown, setShown] = useState(false)
  const [tries, setTries] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  // A one-pixel answer means the still is still being made. The poster stays, and the still is asked for again a little later.
  const loaded = (el: HTMLImageElement): void => {
    if (el.naturalWidth > 1) { setShown(true); return }
    const wait = WAITS[tries]
    if (wait !== undefined) { clearTimeout(timer.current); timer.current = setTimeout(() => setTries((n) => n + 1), wait) }
  }
  const [ground, ink, second] = inks(film)
  const rows = lines(film.title.toUpperCase())
  const size = rows.map((r) => Math.min(30, 272 / Math.max(3, r.length)))
  const scale = Math.min(1, 58 / size.reduce((a, b) => a + b * 0.92, 0))
  let y = 14
  return (
    <span className="still" style={{ background: ground }}>
      <svg viewBox="0 0 160 90" preserveAspectRatio="xMinYMin slice" aria-hidden="true">
        <rect x="10" y="9" width="22" height="2.4" fill={second} />
        {rows.map((r, i) => { const s = size[i]! * scale; y += s * 0.92; return <text key={i} x="10" y={y} fontSize={s} fill={ink} className="still-title">{r}</text> })}
        <text x="10" y="83" fontSize="5.4" fill={ink} opacity=".75" className="still-small">{[film.year, film.directors[0]].filter(Boolean).join('  ·  ').toUpperCase()}</text>
      </svg>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${still(film, width)}${tries ? `&again=${tries}` : ''}`} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" className={shown ? 'in' : ''} onLoad={(e) => loaded(e.currentTarget)} ref={(el) => { if (el?.complete && el.naturalWidth > 1) setShown(true) }} />
    </span>
  )
}
