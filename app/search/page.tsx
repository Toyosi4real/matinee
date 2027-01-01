import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { FilmCard } from '@/components/card'
import { TitleCard } from '@/components/title-card'
import { fold, score } from '@/lib/browse'
import { SceneLine } from '@/components/scenes'
import { catalogue, tree } from '@/lib/catalogue'
import { decade } from '@/lib/film'
import { findScenes } from '@/lib/scenes'
import { scripts } from '@/lib/scripts'
import { didYouMean } from '@/lib/spelling'
import { namer } from '@/lib/names'
import { image, titles } from '@/lib/titles'
import { tmdb } from '@/tmdb/api'
import { hasKey } from '@/tmdb/api/config'

type Props = { searchParams: Promise<{ q?: string | string[] }> }
/** An address can carry "q" twice, which arrives as a list. The first one is the search. */
const asked = async (searchParams: Props['searchParams']): Promise<string> => ([(await searchParams).q ?? ''].flat()[0] ?? '').trim().slice(0, 120)
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> { return { title: `Search: ${(await asked(searchParams)).slice(0, 60)}` } }
const name = namer(tree)

export default async function SearchPage({ searchParams }: Props) {
  const q = await asked(searchParams)
  if (!q) redirect('/browse')
  const { cards, cardById } = catalogue()
  const free = cards.map((f) => ({ f, s: score(f, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s)
  const found = hasKey ? await tmdb.search.multi({ query: q }).then((r) => r.results, () => null) : null
  const fresh = found ? titles(found as never) : []
  const people = (found ?? []).filter((r) => r.media_type === 'person' && !r.adult).slice(0, 8) as unknown as { id: number; name: string; profile_path?: string | null; known_for_department?: string }[]
  const said = findScenes(scripts(), q, { most: 12, each: 2 })
  const meant = free.length === 0 ? didYouMean(cards, q) : null
  const wanted = fold(q)
  // A search for "noir" or "1920s" is often really a search for a category.
  const own = [...new Set(cards.flatMap((f) => [`decade:${decade(f.year)}`, ...f.countries.map((c) => `country:${c}`), ...(f.silent ? [] : f.languages.map((l) => `language:${l}`))]))]
    .map((v): [group: string, value: string] => [v.slice(0, v.indexOf(':')), v.slice(v.indexOf(':') + 1)])
    .filter(([group, value]) => fold(name(group, value)) === wanted).map(([group, value]) => ({ label: name(group, value), href: `/browse?${new URLSearchParams({ [group]: value })}` }))
  const shelves = [...own, ...[...tree.genres.map((g) => ({ label: g.name, href: `/browse?genre=${g.id}` })), ...tree.genres.flatMap((g) => g.branches.map((b) => ({ label: b.name, href: `/browse?branch=${b.id}` }))), ...tree.moods.map((m) => ({ label: m.name, href: `/browse?mood=${m.id}` }))].filter((s) => wanted.length > 1 && fold(s.label).includes(wanted))].slice(0, 8)
  return (
    <div className="wrap search-page">
      <header className="page-head"><p className="eyebrow">Search</p><h1 className="display">“{q}”</h1>
        {meant && <p>Did you mean <Link href={`/search?q=${encodeURIComponent(meant)}`} className="meant">{meant}</Link>?</p>}
        {shelves.length > 0 && <div className="chips">{shelves.map((s) => <Link key={s.href} href={s.href} className="chip">Category: {s.label}</Link>)}</div>}
      </header>
      <section>
        <header className="row-head flat"><div><h2>Free to watch in full</h2><p>{free.length.toLocaleString('en')} {free.length === 1 ? 'film' : 'films'}</p></div>{free.length > 18 && <Link href={`/browse?q=${encodeURIComponent(q)}`} className="btn small">See all, with filters</Link>}</header>
        {free.length === 0 ? <p className="muted">No free film has this in its title or credits. Try a director, an actor, a year, a genre, or a line somebody says.</p> : <div className="grid">{free.slice(0, 18).map(({ f }) => <FilmCard key={f.id} film={f} genre={f.genres[0] && name('genre', f.genres[0])} />)}</div>}
      </section>
      {said.length > 0 && <section><header className="row-head flat"><div><h2>Said on screen</h2><p>Moments where these words are spoken. Each one opens the film at that second.</p></div></header><div className="scenes">{said.map((s) => <SceneLine key={s.film + s.seconds} scene={s} q={q} title={`${cardById.get(s.film)?.title} (${cardById.get(s.film)?.year})`} />)}</div></section>}
      {fresh.length > 0 && <section><header className="row-head flat"><div><h2>New films and series</h2><p>Trailers and where to watch</p></div></header><div className="grid posters">{fresh.slice(0, 18).map((t) => <TitleCard key={t.type + t.id} title={t} />)}</div></section>}
      {people.length > 0 && <section><header className="row-head flat"><div><h2>People</h2></div></header><div className="cast">{people.map((p) => <Link key={p.id} href={`/person/${p.id}`}><span className="face">{p.profile_path && <img src={image(p.profile_path, 'w185')} alt="" loading="lazy" />}</span><b>{p.name}</b><small>{p.known_for_department}</small></Link>)}</div></section>}
      {hasKey && !found && <p className="source" role="status">New films, series and people could not be searched just now: TMDB did not answer. Load the page again in a minute.</p>}
      {!hasKey && <p className="source">Add a free TMDB key to search new films, series and people as well.</p>}
    </div>
  )
}
