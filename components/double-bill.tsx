import Link from 'next/link'
import type { Pairing } from '@/lib/double-bill'
import { runtime } from '@/lib/film'
import { Play } from './icons'
import { Still } from './still'

/** An evening of two films: the new one, and the free classic that goes with it. */
export function DoubleBill({ pair, title, minutes, poster }: { pair: Pairing; title: string; minutes?: number; poster?: string | null }) {
  const total = (minutes ?? 0) + pair.film.minutes
  return (
    <section className="bill">
      <div className="bill-text">
        <p className="eyebrow">Double bill</p>
        <h2>{title} <i>+</i> {pair.film.title}</h2>
        <p>{pair.why}. The second half of the evening is free: <b>{pair.film.title}</b> ({pair.film.year}) plays in full here.{minutes ? ` Together they run ${runtime(total)}.` : ''}</p>
        <Link href={`/film/${pair.film.id}?play=1`} className="btn main"><Play width={18} height={18} />Play {pair.film.title}</Link>
      </div>
      <div className="bill-pics" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <span className="bill-new">{poster && <img src={poster} alt="" loading="lazy" />}</span>
        <span className="bill-old"><Still film={pair.film} width={500} /></span>
      </div>
    </section>
  )
}
