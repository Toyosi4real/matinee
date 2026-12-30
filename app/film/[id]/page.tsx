import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { FilmActions } from '@/components/actions'
import { FilmCard } from '@/components/card'
import { Player } from '@/components/player'
import { catalogue, tree } from '@/lib/catalogue'
import { decade, runtime } from '@/lib/film'
import { excerpt } from '@/lib/text'
import { namer, reason } from '@/lib/names'
import { alike } from '@/lib/recommend'
import { Rating } from '@/components/rating'
import { SceneSearch } from '@/components/scenes'
import { FilmSources } from '@/components/sources'
import { scripts } from '@/lib/scripts'

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ play?: string; region?: string; t?: string }> }
const name = namer(tree)

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const film = catalogue().filmById.get((await params).id)
  if (!film) return { title: 'Film not found' }
  const title = `${film.title} (${film.year})`
  const description = excerpt(film.summary, 180)
  // What a chat or a social site shows when somebody shares the link.
  return { title, description, openGraph: { type: 'video.movie', siteName: 'Matinee', title, description, images: film.art ? [film.art.url] : [] }, twitter: { card: 'summary' } }
}

export default async function FilmPage({ params, searchParams }: Props) {
  const { filmById, cardById, cards } = catalogue()
  const film = filmById.get((await params).id)
  if (!film) notFound()
  const sp = await searchParams
  const card = cardById.get(film.id)!
  const more = alike(cards, card, reason(tree), 12)
  const to = (group: string, value: string): string => `/browse?${new URLSearchParams({ [group]: value })}`
  const people: [string, string, string[]][] = [['Directed by', 'director', film.directors], ['With', 'actor', film.cast], ['Written by', '', film.writers], ['Music by', '', film.music], ['Made by', 'studio', film.studios], ['Based on', '', film.basedOn], ['Set in', '', film.places]]
  const page = `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(film.video.file.replaceAll(' ', '_'))}`
  return (
    <div className="film wrap">
      <Player film={film} autoPlay={sp.play === '1'} startAt={sp.t && /^\d{1,6}$/.test(sp.t) ? Number(sp.t) : undefined} />
      <div className="film-body">
        <div className="film-main">
          <p className="eyebrow">{film.genres.map((g) => name('genre', g)).join(' · ') || 'Film'}</p>
          <h1 className="display">{film.title}</h1>
          <p className="film-facts">
            <Link href={to('decade', String(decade(film.year)))}>{film.year}</Link><span>{runtime(film.minutes)}</span>
            {film.countries.slice(0, 2).map((c) => <Link key={c} href={to('country', c)}>{c}</Link>)}
            <span>{film.silent ? 'Silent' : film.languages.slice(0, 2).join(', ') || 'Sound'}</span><span>{film.colour ? 'Colour' : 'Black and white'}</span>
            {film.video.subtitles.length > 0 && <span>Subtitles in {film.video.subtitles.length} {film.video.subtitles.length === 1 ? 'language' : 'languages'}</span>}
            {film.tmdb && <Rating id={film.tmdb} />}
          </p>
          <FilmActions id={film.id} title={film.title} />
          {film.summary && <p className="film-sum">{film.summary}</p>}
          {film.note && <p className="film-note">{film.note}</p>}
          <dl className="credits">
            {people.filter(([, , list]) => list.length > 0).map(([label, group, list]) => (
              <div key={label}><dt>{label}</dt><dd>{list.map((p, i) => <span key={p}>{group && (group !== 'actor' || i < 6) ? <Link href={to(group, p)}>{p}</Link> : p}{i < list.length - 1 && ', '}</span>)}</dd></div>
            ))}
          </dl>
          {scripts().has(film.id) && <SceneSearch film={film.id} />}
          <FilmSources title={film.title} year={film.year} id={film.id} tmdb={film.tmdb} region={sp.region} original={page} sizes={film.video.sizes.map(([p]) => p)} />
          <h2 className="sub">Filed under</h2>
          <div className="chips">
            {film.genres.map((g) => <Link key={g} href={to('genre', g)} className="chip">{name('genre', g)}</Link>)}
            {film.branches.map((b) => <Link key={b} href={to('branch', b)} className="chip">{name('branch', b)}</Link>)}
            {film.moods.map((m) => <Link key={m} href={to('mood', m)} className="chip">{name('mood', m)}</Link>)}
            <Link href={to('decade', String(decade(film.year)))} className="chip">{decade(film.year)}s</Link>
          </div>
          <p className="source">
            This film is free to show: <b>{film.video.licence}</b>. The copy is hosted by <a href={page} rel="noreferrer">Wikimedia Commons</a>.
            {film.wikipedia && <> The summary is from <a href={`https://en.wikipedia.org/wiki/${encodeURIComponent(film.wikipedia.replaceAll(' ', '_'))}`} rel="noreferrer">Wikipedia</a> (CC BY-SA 4.0).</>}
          </p>
        </div>
        {more.length > 0 && (
          <aside className="film-more">
            <h2 className="sub">More like this</h2>
            <div className="grid">{more.map((p) => <FilmCard key={p.film.id} film={p.film} genre={p.film.genres[0] && name('genre', p.film.genres[0])} why={p.because.share.replace(/^./, (c) => c.toUpperCase())} />)}</div>
          </aside>
        )}
      </div>
    </div>
  )
}
