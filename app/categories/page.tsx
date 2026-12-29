import type { Metadata } from 'next'
import Link from 'next/link'
import { Still } from '@/components/still'
import { GROUPS, LENGTHS, values, type Group } from '@/lib/browse'
import { catalogue, tree } from '@/lib/catalogue'
import { namer } from '@/lib/names'

// Made again at most once an hour, and at once when the owner hides or restores a film.
export const revalidate = 3600
export const metadata: Metadata = { title: 'Categories', description: 'Every way into the collection: genres and the kinds of film inside them, moods, decades, countries, languages, lengths, people and studios.' }

const name = namer(tree)
const link = (g: Group, v: string): string => `/browse?${new URLSearchParams({ [g]: v })}`

function Cloud({ group, title, line, list }: { group: Group; title: string; line: string; list: [string, number][] }) {
  return (
    <section className="cat-block" id={group}>
      <h2>{title}</h2><p className="muted">{line}</p>
      <div className="chips big">{list.map(([v, n]) => <Link key={v} href={link(group, v)} className="chip">{name(group, v)}<small>{n.toLocaleString('en')}</small></Link>)}</div>
    </section>
  )
}

export default function Categories() {
  const { cards } = catalogue()
  const counts = Object.fromEntries(GROUPS.map((g) => [g, new Map<string, number>()])) as Record<Group, Map<string, number>>
  for (const f of cards) for (const g of GROUPS) for (const v of values(f, g)) counts[g].set(v, (counts[g].get(v) ?? 0) + 1)
  const top = (g: Group, n: number): [string, number][] => [...counts[g]].sort((a, b) => b[1] - a[1]).slice(0, n)
  return (
    <div className="wrap cats">
      <header className="page-head">
        <p className="eyebrow">{cards.length.toLocaleString('en')} free films</p>
        <h1 className="display">Every way in</h1>
        <p className="muted">Start anywhere. Once you are in, every choice can be combined with any other: silent horror from Germany, short comedies of the 1910s, anything by one director.</p>
        <nav className="chips" aria-label="On this page">{[['genres', 'Genres'], ['mood', 'Moods'], ['decade', 'Decades'], ['length', 'Length'], ['country', 'Countries'], ['language', 'Languages'], ['director', 'Directors'], ['actor', 'Actors'], ['studio', 'Studios']].map(([id, label]) => <a key={id} href={`#${id}`} className="chip">{label}</a>)}</nav>
      </header>
      <section id="genres" className="genres">
        {tree.genres.map((g) => {
          const lead = cards.find((f) => f.genres[0] === g.id) ?? cards.find((f) => f.genres.includes(g.id))
          const total = counts.genre.get(g.id) ?? 0
          if (!lead || total === 0) return null
          return (
            <article key={g.id} className="genre">
              <Link href={link('genre', g.id)} className="genre-pic"><Still film={lead} width={500} /><span><b className="display">{g.name}</b><small>{total.toLocaleString('en')} films</small></span></Link>
              <ul>{g.branches.filter((b) => counts.branch.get(b.id)).map((b) => <li key={b.id}><Link href={`/browse?genre=${g.id}&branch=${b.id}`}>{b.name}<small>{counts.branch.get(b.id)!.toLocaleString('en')}</small></Link></li>)}</ul>
            </article>
          )
        })}
      </section>
      <Cloud group="mood" title="By mood" line="For when you know the feeling, not the title" list={tree.moods.map((m) => [m.id, counts.mood.get(m.id) ?? 0] as [string, number]).filter((m) => m[1] > 0)} />
      <Cloud group="decade" title="By decade" line="More than a century of film" list={[...counts.decade].sort((a, b) => Number(a[0]) - Number(b[0]))} />
      <Cloud group="length" title="By length" line="From one-minute wonders to full evenings" list={LENGTHS.map((l) => [l.id, counts.length.get(l.id) ?? 0] as [string, number])} />
      <Cloud group="kind" title="Picture and sound" line="Silent or sound, colour or black and white" list={[...counts.kind]} />
      <Cloud group="country" title="By country" line={`Films from ${counts.country.size} countries`} list={top('country', 48)} />
      <Cloud group="language" title="By language" line="The language spoken in sound films" list={top('language', 36)} />
      <Cloud group="director" title="By director" line="The fifty with the most films here" list={top('director', 50)} />
      <Cloud group="actor" title="By actor" line="The faces you will see most" list={top('actor', 50)} />
      <Cloud group="studio" title="By studio" line="The companies behind the films" list={top('studio', 40)} />
    </div>
  )
}
