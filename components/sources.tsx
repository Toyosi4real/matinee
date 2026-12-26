import Link from 'next/link'
import { image } from '@/lib/titles'
import { api } from '@/tmdb/api/api'
import { hasKey } from '@/tmdb/api/config'
import { Play } from './icons'
import { MySources } from './my-sources'

export interface Where { provider_id: number; provider_name: string; logo_path: string | null }
export interface Place { link?: string; flatrate?: Where[]; free?: Where[]; ads?: Where[]; rent?: Where[]; buy?: Where[] }
export type Places = Record<string, Place>
const country = new Intl.DisplayNames('en', { type: 'region' })
const KINDS: [keyof Omit<Place, 'link'>, string][] = [['free', 'Free'], ['ads', 'Free with ads'], ['flatrate', 'Subscription'], ['rent', 'Rent'], ['buy', 'Buy']]

/**
 * Every legal place to watch a film, numbered like the source buttons on other sites.
 * Source 1 is our own player whenever the film is free to show. The rest are the services that hold the rights.
 */
export function SourceList({ places, region, free, own, base, kind = 'film', title, year }: { places: Places; region?: string; free?: string; own?: { label: string; detail: string; href: string }[]; base: string; kind?: string; title: string; year: number | string }) {
  const regions = Object.keys(places).sort()
  const here = region && regions.includes(region) ? region : regions.includes('US') ? 'US' : regions[0]
  const place = here ? places[here] : undefined
  const seen = new Set<number>()
  const others = place ? KINDS.flatMap(([key, label]) => (place[key] ?? []).filter((w) => !seen.has(w.provider_id) && seen.add(w.provider_id)).map((w) => ({ ...w, label }))) : []
  let n = 0
  return (
    <section id="sources" className="sources">
      <h2 className="sub">Sources{others.length > 0 && here ? ` · ${country.of(here)}` : ''}</h2>
      <ol>
        {free && <li className="own"><Link href={`/film/${free}?play=1`}><i>{++n}</i><span className="src-logo"><Play width={18} height={18} /></span><span><b>Matinee</b><small>The whole film, free, in our player</small></span><em>Play</em></Link></li>}
        {own?.map((o) => <li key={o.href} className={o.href.startsWith('#') ? 'own' : ''}><a href={o.href} rel="noreferrer"><i>{++n}</i><span className="src-logo"><Play width={18} height={18} /></span><span><b>{o.label}</b><small>{o.detail}</small></span><em>{o.href.startsWith('#') ? 'Playing' : 'Open'}</em></a></li>)}
        {others.slice(0, 10).map((w) => (
          <li key={w.provider_id}><a href={place!.link} rel="noreferrer" target="_blank"><i>{++n}</i><span className="src-logo">{w.logo_path && <img src={image(w.logo_path, 'w92')} alt="" loading="lazy" />}</span><span><b>{w.provider_name}</b><small>{w.label}</small></span><em>Open</em></a></li>
        ))}
      </ol>
      {n === 0 && <p className="muted">No service lists this {kind} yet. Matinee plays only films that are free to show, and points to the rightful services for everything else.</p>}
      {others.length > 10 && <details className="regions more"><summary>Show {others.length - 10} more</summary><ol>{others.slice(10).map((w) => (
        <li key={w.provider_id}><a href={place!.link} rel="noreferrer" target="_blank"><i>{++n}</i><span className="src-logo">{w.logo_path && <img src={image(w.logo_path, 'w92')} alt="" loading="lazy" />}</span><span><b>{w.provider_name}</b><small>{w.label}</small></span><em>Open</em></a></li>
      ))}</ol></details>}
      <MySources title={title} year={year} from={n} />
      {regions.length > 1 && <details className="regions"><summary>Sources in another country</summary><div className="chips">{regions.map((r) => <Link key={r} href={`${base}${base.includes('?') ? '&' : '?'}region=${r}#sources`} className={`chip${r === here ? ' on' : ''}`} scroll={false}>{country.of(r)}</Link>)}</div></details>}
      {others.length > 0 && <p className="source">Outside sources open on the service that holds the rights. Availability is supplied by JustWatch.</p>}
    </section>
  )
}

/** Sources for one of our free films: our own copy first, then anywhere else it can be found. */
export async function FilmSources({ id, tmdb, region, original, sizes, title, year }: { title: string; year: number | string; id: string; tmdb: number | null; region?: string; original: string; sizes: number[] }) {
  const places = hasKey && tmdb ? await api.fetcher<{ results?: Places }>({ endpoint: `movie/${tmdb}/watch/providers` }).then((r) => r.results ?? {}, () => ({})) : {}
  const own = [
    { label: 'Matinee', detail: `The whole film, free${sizes.length ? ` · up to ${Math.max(...sizes)}p` : ''}`, href: '#main' },
    { label: 'Wikimedia Commons', detail: 'The original file, free to download', href: original },
  ]
  return <SourceList places={places} region={region} own={own} base={`/film/${id}`} title={title} year={year} />
}
