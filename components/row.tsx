'use client'
import Link from 'next/link'
import { useRef, type ReactNode } from 'react'
import { calm } from '@/lib/motion'
import { Left, Right } from './icons'

/** A shelf that scrolls sideways, by swipe, trackpad, keyboard or the arrows. */
export function Row({ title, line, href, children }: { title: string; line?: string; href?: string; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null)
  const move = (way: number): void => track.current?.scrollBy({ left: way * track.current.clientWidth * 0.85, behavior: calm() ? 'auto' : 'smooth' })
  return (
    <section className="row">
      <header className="row-head">
        <div>
          <h2>{href ? <Link href={href}>{title}<Right width={16} height={16} /></Link> : title}</h2>
          {line && <p>{line}</p>}
        </div>
        <div className="row-arrows">
          <button type="button" onClick={() => move(-1)} aria-label={`Scroll ${title} back`}><Left /></button>
          <button type="button" onClick={() => move(1)} aria-label={`Scroll ${title} forward`}><Right /></button>
        </div>
      </header>
      <div className="row-track" ref={track}>{children}</div>
    </section>
  )
}
