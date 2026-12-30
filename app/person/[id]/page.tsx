import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { FilmCard } from '@/components/card'
import { Setup } from '@/components/setup'
import { TitleCard } from '@/components/title-card'
import { catalogue } from '@/lib/catalogue'
import { excerpt, split } from '@/lib/text'
import { image, titles, type Raw } from '@/lib/titles'
import { api, TmdbError } from '@/tmdb/api/api'
import { hasKey } from '@/tmdb/api/config'

type Props = { params: Promise<{ id: string }> }
interface Person { id: number; adult?: boolean; name: string; biography?: string; birthday?: string | null; deathday?: string | null; place_of_birth?: string | null; known_for_department?: string; profile_path?: string | null; combined_credits?: { cast: Raw[]; crew: Raw[] } }
const load = (id: string): Promise<Person> => api.fetcher<Person>({ endpoint: `person/${id}`, params: { append_to_response: 'combined_credits' } })

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  if (!hasKey || !/^\d{1,9}$/.test(id)) return {}
  const p = await load(id).catch(() => null)
  if (!p || p.adult) return {}
  const description = excerpt(p.biography ?? '', 180) || undefined
  return { title: p.name, description, openGraph: { type: 'profile', siteName: 'Matinee', title: p.name, description, images: p.profile_path ? [image(p.profile_path, 'h632')] : [] }, twitter: { card: 'summary' } }
}

export default async function PersonPage({ params }: Props) {
  const { id } = await params
  if (!/^\d{1,9}$/.test(id)) notFound()
  if (!hasKey) return <Setup />
  let p: Person
  try { p = await load(id) } catch (e) { if (e instanceof TmdbError && e.status === 404) notFound(); return <Setup problem={e instanceof TmdbError ? e.status : 503} /> }
  if (p.adult) notFound()
  const all = [...(p.known_for_department === 'Acting' ? p.combined_credits?.cast ?? [] : p.combined_credits?.crew ?? []), ...(p.combined_credits?.cast ?? []), ...(p.combined_credits?.crew ?? [])]
  const seen = new Set<string>()
  const work = titles(all.sort((a, b) => (b.vote_count ?? 0) - (a.vote_count ?? 0))).filter((t) => !seen.has(t.type + t.id) && seen.add(t.type + t.id)).slice(0, 36)
  const free = catalogue().cards.filter((f) => f.directors.includes(p.name) || f.cast.includes(p.name)).slice(0, 12)
  const [start, rest] = split(p.biography ?? '', 420)
  const date = (d: string): string => new Date(`${d}T12:00:00Z`).toLocaleDateString('en', { year: 'numeric', month: 'long', day: 'numeric' })
  return (
    <div className="wrap person">
      <header className="person-top">
        <span className="face big">{p.profile_path && <img src={image(p.profile_path, 'h632')} alt={`Portrait of ${p.name}`} />}</span>
        <div>
          <p className="eyebrow">{p.known_for_department === 'Acting' ? 'Actor' : p.known_for_department ?? 'Film-maker'}</p>
          <h1 className="display">{p.name}</h1>
          <p className="muted">{[p.birthday && `Born ${date(p.birthday)}`, p.place_of_birth, p.deathday && `Died ${date(p.deathday)}`].filter(Boolean).join(' · ')}</p>
          {start && (rest ? <details className="bio"><summary>{start} <u>Read more</u></summary>{rest.split(/\n+/).map((text, i) => <p key={i}>{text}</p>)}</details> : <p className="bio">{start}</p>)}
        </div>
      </header>
      {free.length > 0 && <section><h2 className="sub">Free to watch here, in full</h2><div className="grid">{free.map((f) => <FilmCard key={f.id} film={f} />)}</div></section>}
      <section><h2 className="sub">Known for</h2>{work.length === 0 ? <p className="muted">No credits are listed yet.</p> : <div className="grid posters">{work.map((t) => <TitleCard key={t.type + t.id} title={t} />)}</div>}</section>
    </div>
  )
}
