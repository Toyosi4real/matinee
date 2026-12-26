import Link from 'next/link'
import { image, type Title } from '@/lib/titles'

export function TitleCard({ title }: { title: Title }) {
  return (
    <Link href={`/title/${title.type}/${title.id}`} className="tcard" prefetch={false}>
      <span className="tcard-pic">
        <b className="display">{title.name}</b>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {title.poster && <img src={image(title.poster, 'w342')} alt="" loading="lazy" decoding="async" />}
        {title.votes >= 20 && <span className="tcard-score">★ {title.rating.toFixed(1)}</span>}
      </span>
      <span className="card-title">{title.name}</span>
      <span className="card-meta">{[title.year, title.type === 'tv' ? 'Series' : 'Film'].filter(Boolean).join(' · ')}</span>
    </Link>
  )
}
