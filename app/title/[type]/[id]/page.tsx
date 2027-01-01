import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Play } from '@/components/icons'
import { Row } from '@/components/row'
import { DoubleBill } from '@/components/double-bill'
import { Setup } from '@/components/setup'
import { pairFor } from '@/lib/double-bill'
import { SourceList, type Places } from '@/components/sources'
import { TitleCard } from '@/components/title-card'
import { Trailer } from '@/components/trailer'
import { catalogue, tree } from '@/lib/catalogue'
import { runtime } from '@/lib/film'
import { excerpt } from '@/lib/text'
import { image, titles, type Raw, type Title } from '@/lib/titles'
import { api, TmdbError } from '@/tmdb/api/api'
import { hasKey } from '@/tmdb/api/config'

type Props = { params: Promise<{ type: string; id: string }>; searchParams: Promise<{ region?: string; season?: string }> }
interface Detail {
  id: number; adult?: boolean; title?: string; name?: string; tagline?: string; overview?: string; release_date?: string; first_air_date?: string; runtime?: number; status?: string
  poster_path?: string | null; backdrop_path?: string | null; vote_average: number; vote_count: number; genres: { id: number; name: string }[]
  number_of_seasons?: number; number_of_episodes?: number; seasons?: { season_number: number; name: string; episode_count: number; air_date?: string | null }[]; created_by?: { id: number; name: string }[]
  production_companies?: { id: number; name: string }[]
  videos?: { results: { key: string; site: string; type: string; name: string; official?: boolean }[] }
  credits?: { cast: { id: number; name: string; character?: string; profile_path?: string | null }[]; crew: { id: number; name: string; job: string }[] }
  recommendations?: { results: Raw[] }
  'watch/providers'?: { results: Places }
}
interface Season { episodes: { id: number; episode_number: number; name: string; overview: string; air_date?: string | null; runtime?: number | null; still_path?: string | null }[] }

const today = (): string => new Date().toISOString().slice(0, 10)
/** "March 12, 2024", and for a film or an episode that has not been shown yet, that it is still to come. */
const aired = (date: string): string => `${date > today() ? 'Coming ' : ''}${new Date(`${date}T12:00:00Z`).toLocaleDateString('en', { year: 'numeric', month: 'long', day: 'numeric' })}`

const load = (type: string, id: string): Promise<Detail> => api.fetcher<Detail>({ endpoint: `${type}/${id}`, params: { append_to_response: 'videos,credits,recommendations,watch/providers' } })

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { type, id } = await params
  if (!hasKey || !/^(movie|tv)$/.test(type) || !/^\d{1,9}$/.test(id)) return {}
  const d = await load(type, id).catch(() => null)
  if (!d || d.adult) return {}
  const title = d.title ?? d.name
  const description = excerpt(d.overview ?? '', 180) || undefined
  const picture = d.backdrop_path ?? d.poster_path
  return { title, description, openGraph: { type: type === 'tv' ? 'video.tv_show' : 'video.movie', siteName: 'Matinee', title, description, images: picture ? [image(picture, 'w780')] : [] }, twitter: { card: d.backdrop_path ? 'summary_large_image' : 'summary' } }
}

export default async function TitlePage({ params, searchParams }: Props) {
  const { type, id } = await params
  const sp = await searchParams
  if (!/^(movie|tv)$/.test(type) || !/^\d{1,9}$/.test(id)) notFound()
  if (!hasKey) return <Setup />
  let d: Detail
  try { d = await load(type, id) } catch (e) { if (e instanceof TmdbError && e.status === 404) notFound(); return <Setup problem={e instanceof TmdbError ? e.status : 503} /> }
  if (d.adult) notFound()
  const { cards, freeByTmdb } = catalogue()
  const name = d.title ?? d.name ?? 'Untitled'
  const released = d.release_date ?? d.first_air_date ?? ''
  const year = released.slice(0, 4)
  const clips = (d.videos?.results ?? []).filter((v) => v.site === 'YouTube' && /^[\w-]{6,20}$/.test(v.key))
  const trailer = clips.find((v) => v.type === 'Trailer' && v.official) ?? clips.find((v) => v.type === 'Trailer') ?? clips.find((v) => v.type === 'Teaser') ?? clips[0]
  const others = clips.filter((v) => v !== trailer).slice(0, 5)
  const places = d['watch/providers']?.results ?? {}
  const regions = Object.keys(places).sort()
  const region = sp.region && regions.includes(sp.region) ? sp.region : regions.includes('US') ? 'US' : regions[0]
  const free = type === 'movie' ? freeByTmdb.get(d.id) : undefined
  const directors = type === 'movie' ? (d.credits?.crew ?? []).filter((c) => c.job === 'Director') : d.created_by ?? []
  const more: Title[] = titles(d.recommendations?.results, type as 'movie' | 'tv').slice(0, 18)
  const ours = (d.genres ?? []).flatMap((g) => tree.genres.filter((t) => (t.tmdb ?? []).includes(g.id)).map((t) => t.id))
  const pair = type === 'movie' && !free ? pairFor(cards, { genres: [...new Set(ours)], people: [...directors.map((p) => p.name), ...(d.credits?.cast ?? []).slice(0, 12).map((c) => c.name)], ids: (d.recommendations?.results ?? []).map((r) => freeByTmdb.get(r.id)).filter((x) => x !== undefined) }, (g) => tree.genres.find((t) => t.id === g)?.name ?? g) : null
  const seasons = (d.seasons ?? []).filter((s) => s.season_number > 0 && s.episode_count > 0)
  const seasonNo = seasons.find((s) => String(s.season_number) === sp.season)?.season_number ?? seasons[0]?.season_number
  const season = type === 'tv' && seasonNo !== undefined ? await api.fetcher<Season>({ endpoint: `tv/${id}/season/${seasonNo}` }).catch(() => null) : null
  return (
    <div className="title">
      <div className="title-back">{d.backdrop_path && <img src={image(d.backdrop_path, 'w1280')} alt="" />}</div>
      <div className="title-top wrap">
        <div className="title-poster"><b className="display">{name}</b>{d.poster_path && <img src={image(d.poster_path, 'w500')} alt={`Poster of ${name}`} />}</div>
        <div className="title-text">
          <p className="eyebrow">{type === 'tv' ? 'Series' : 'Film'}{d.genres.length > 0 && ` · ${d.genres.map((g) => g.name).join(' · ')}`}</p>
          <h1 className="display">{name}</h1>
          <p className="film-facts">
            {released > today() ? <span>{aired(released)}</span> : year && <span>{year}</span>}{d.runtime ? <span>{runtime(d.runtime)}</span> : null}
            {d.number_of_seasons ? <span>{d.number_of_seasons} {d.number_of_seasons === 1 ? 'season' : 'seasons'}{d.number_of_episodes ? ` · ${d.number_of_episodes} ${d.number_of_episodes === 1 ? 'episode' : 'episodes'}` : ''}</span> : null}
            {d.vote_count >= 20 && <span className="rating" title={`${d.vote_count.toLocaleString('en')} votes on TMDB`}>★ {d.vote_average.toFixed(1)}</span>}
            {d.status && d.status !== 'Released' && <span>{d.status}</span>}
          </p>
          {d.tagline && <p className="tagline">{d.tagline}</p>}
          <p className="film-sum">{d.overview || 'No summary has been written for this one yet.'}</p>
          <div className="actions">
            {free && <Link href={`/film/${free}?play=1`} className="btn main"><Play width={18} height={18} />Watch the whole film free</Link>}
            {trailer && <a href="#trailer" className={`btn${free ? '' : ' main'}`}><Play width={18} height={18} />Watch the trailer</a>}
            <a href="#sources" className="btn">Where to watch</a>
          </div>
          {directors.length > 0 && <p className="muted">{type === 'movie' ? 'Directed by ' : 'Created by '}{directors.slice(0, 3).map((p, i) => <span key={p.id}>{i > 0 && ', '}<Link href={`/person/${p.id}`} className="plain">{p.name}</Link></span>)}</p>}
        </div>
      </div>
      <div className="wrap title-body">
        {trailer && <section id="trailer"><h2 className="sub">Trailer</h2><div className="trailers"><Trailer id={trailer.key} name={trailer.name} />{others.length > 0 && <div className="trailers-more">{others.map((v) => <Trailer key={v.key} id={v.key} name={v.name} />)}</div>}</div></section>}
        <SourceList places={places} region={sp.region} free={free} base={`/title/${type}/${id}${sp.season ? `?season=${sp.season}` : ''}`} kind={type === 'tv' ? 'series' : 'film'} title={name} year={year} />
        {pair && <DoubleBill pair={pair} title={name} minutes={d.runtime ?? undefined} poster={d.poster_path ? image(d.poster_path, 'w342') : null} />}
        {seasonNo !== undefined && (
          <section id="episodes">
            <h2 className="sub">Episodes</h2>
            <div className="chips">{seasons.map((s) => <Link key={s.season_number} href={`?season=${s.season_number}${region ? `&region=${region}` : ''}#episodes`} className={`chip${s.season_number === seasonNo ? ' on' : ''}`} aria-current={s.season_number === seasonNo ? 'page' : undefined} scroll={false}>{s.name}<small>{s.episode_count}</small></Link>)}</div>
            {!season && <p className="muted" role="status" style={{ marginTop: 18 }}>The episodes could not be loaded just now: TMDB did not answer. Load the page again in a minute.</p>}
            {season && <ol className="episodes">{season.episodes.map((e) => (
              <li key={e.id}><span className="ep-pic">{e.still_path && <img src={image(e.still_path, 'w342')} alt="" loading="lazy" />}<i>{e.episode_number}</i></span><div><b>{e.name}</b><small>{[e.air_date && aired(e.air_date), e.runtime ? `${e.runtime} min` : ''].filter(Boolean).join(' · ')}</small><p>{e.overview}</p></div></li>
            ))}</ol>}
          </section>
        )}
        {(d.credits?.cast.length ?? 0) > 0 && (
          <section><h2 className="sub">Cast</h2><div className="cast">{d.credits!.cast.slice(0, 14).map((c) => (
            <Link key={c.id} href={`/person/${c.id}`} prefetch={false}><span className="face">{c.profile_path && <img src={image(c.profile_path, 'w185')} alt="" loading="lazy" />}</span><b>{c.name}</b><small>{c.character}</small></Link>
          ))}</div></section>
        )}
      </div>
      {more.length > 0 && <Row title="If you like this">{more.map((t) => <TitleCard key={t.id} title={t} />)}</Row>}
    </div>
  )
}
