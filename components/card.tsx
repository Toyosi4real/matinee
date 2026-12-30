'use client'
import Link from 'next/link'
import { useRef, useState } from 'react'
import { COMMONS, moment, runtime, type Card } from '@/lib/film'
import { calm } from '@/lib/motion'
import { Still } from './still'

export function FilmCard({ film, genre, why, progress, wide }: { film: Card; genre?: string; why?: string; progress?: number; wide?: boolean }) {
  const [preview, setPreview] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const enter = (): void => { if (film.clip && matchMedia('(hover: hover)').matches && !calm()) timer.current = setTimeout(() => setPreview(true), 650) }
  const leave = (): void => { clearTimeout(timer.current); setPreview(false) }
  return (
    <Link href={`/film/${film.id}`} className={`card${wide ? ' wide' : ''}`} onPointerEnter={enter} onPointerLeave={leave} prefetch={false}>
      <span className="card-pic">
        <Still film={film} width={wide ? 960 : 500} />
        {preview && film.clip && <video src={`${COMMONS}${film.clip}#t=${moment(film.seconds)}`} muted autoPlay playsInline loop preload="auto" onCanPlay={(e) => e.currentTarget.classList.add('in')} />}
        <span className="card-len">{runtime(film.minutes)}</span>
        {progress !== undefined && <span className="card-bar"><i style={{ width: `${Math.round(progress * 100)}%` }} /></span>}
      </span>
      <span className="card-title">{film.title}</span>
      <span className="card-meta">{[film.year, genre, film.silent ? 'Silent' : null].filter(Boolean).join(' · ')}</span>
      {why && <span className="card-why">{why}</span>}
    </Link>
  )
}
