'use client'
import { useState } from 'react'
import { Play } from './icons'

/** A trailer from YouTube. Nothing from YouTube loads until play is pressed, and then only its no-cookie player. */
export function Trailer({ id, name }: { id: string; name: string }) {
  const [on, setOn] = useState(false)
  return (
    <div className="trailer">
      {on ? <iframe src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0`} title={name} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        : <button type="button" onClick={() => setOn(true)} aria-label={`Play ${name}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`} alt="" loading="lazy" /><i><Play width={30} height={30} /></i><span>{name}</span>
          </button>}
    </div>
  )
}
