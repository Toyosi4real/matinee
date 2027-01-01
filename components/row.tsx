'use client'
import Link from 'next/link'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { calm } from '@/lib/motion'
import { Left, Right } from './icons'

/** A shelf that scrolls sideways, by swipe, trackpad, keyboard or the arrows. */
export function Row({ title, line, href, children }: { title: string; line?: string; href?: string; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null)
  // An arrow is there to be pressed only while there is more on its side.
  const [edge, setEdge] = useState({ start: true, end: false })
  useEffect(() => {
    const el = track.current!
    const look = (): void => { const start = el.scrollLeft < 8; const end = el.scrollLeft + el.clientWidth > el.scrollWidth - 8; setEdge((was) => (was.start === start && was.end === end ? was : { start, end })) }
    const size = new ResizeObserver(look)
    size.observe(el)
    el.addEventListener('scroll', look, { passive: true })
    return () => { size.disconnect(); el.removeEventListener('scroll', look) }
  }, [children])
  const move = (way: number): void => track.current?.scrollBy({ left: way * track.current.clientWidth * 0.85, behavior: calm() ? 'auto' : 'smooth' })
  return (
    <section className="row">
      <header className="row-head">
        <div>
          <h2>{href ? <Link href={href}>{title}<Right width={16} height={16} /></Link> : title}</h2>
          {line && <p>{line}</p>}
        </div>
        <div className="row-arrows">
          <button type="button" aria-disabled={edge.start} onClick={() => move(-1)} aria-label={`Scroll ${title} back`}><Left /></button>
          <button type="button" aria-disabled={edge.end} onClick={() => move(1)} aria-label={`Scroll ${title} forward`}><Right /></button>
        </div>
      </header>
      <div className="row-track" ref={track}>{children}</div>
    </section>
  )
}
