import Link from 'next/link'
import { FilmCard } from '@/components/card'
import { Hero, type Feature } from '@/components/hero'
import { NewHero } from '@/components/new-hero'
import { Personal } from '@/components/personal'
import { Row } from '@/components/row'
import { Still } from '@/components/still'
import { TrendingRows } from '@/components/trending'
import { catalogue, tree } from '@/lib/catalogue'
import { decade, type Card } from '@/lib/film'
import { leading, shelves } from '@/lib/home'
import { namer } from '@/lib/names'
import { newFeatures } from '@/lib/new-hero'

export const revalidate = 3600

const name = namer(tree)
const genreOf = (f: Card): string | undefined => (f.genres[0] ? name('genre', f.genres[0]) : undefined)

export default async function Home() {
  const { cards, cardById, films, curation } = catalogue()
  // The owner chooses whether the page opens with this week's new films or with the free ones.
  const fresh = curation.hero === 'new' ? await newFeatures() : []
  // The films the owner has featured lead; a different set of celebrated films fills the other places each day.
  const day = Math.floor(Date.now() / 86_400_000)
  const features: Feature[] = leading(films, curation.pins, day).map((f) => ({ film: cardById.get(f.id)!, summary: f.summary, genre: f.genres[0] ? name('genre', f.genres[0]) : 'Film' }))
  const { celebrated, rows, used } = shelves(cards, curation, features.map((f) => f.film.id))
  const decades = [...new Set(cards.map((f) => decade(f.year)))].sort((a, b) => a - b)

  return (
    <>
      {fresh.length > 0 ? <NewHero features={fresh} /> : features.length > 0 && <Hero features={features} />}
      <Personal />
      <TrendingRows />
      <Row title="Free to watch in full" line="The most celebrated films in the collection" href="/browse">
        {celebrated.map((f) => <FilmCard key={f.id} film={f} genre={genreOf(f)} wide />)}
      </Row>
      <section className="row wrap">
        <div className="tn-promo">
          <div className="tn-promo-text">
            <p className="eyebrow">Tonight</p>
            <h2>How long have you got?</h2>
            <p>Say how much time there is and what you are in the mood for. Matinee plans the night from the free films: a short to open, the main feature, intermissions, and an ending when you need one.</p>
            <div className="chips big">
              {[90, 150, 240].map((m) => <Link key={m} href={`/tonight?t=${m}`} className="chip">{m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : `${m / 60} h`}</Link>)}
              <Link href="/tonight" className="btn main small">Plan my night</Link>
            </div>
          </div>
          <div className="tn-promo-bars" aria-hidden="true">
            {[[7, 4, 68], [14, 5, 52, 8], [5, 3, 44, 6, 38]].map((row, r) => <span key={r}>{row.map((w, i) => <i key={i} className={w > 20 ? 'f' : w < 9 && i % 2 ? 'p' : 's'} style={{ flexGrow: w }} />)}</span>)}
          </div>
        </div>
      </section>
      <section className="row">
        <header className="row-head"><div><h2>What are you in the mood for?</h2><p>Twelve moods, drawn from 130 kinds of film</p></div></header>
        <div className="moods wrap">
          {tree.moods.map((m) => {
            const lead = cards.find((f) => f.moods.includes(m.id) && !used.has(f.id)) ?? cards.find((f) => f.moods.includes(m.id))
            return lead && (
              <Link key={m.id} href={`/browse?mood=${m.id}`} className="mood">
                <Still film={lead} width={500} />
                <span><b className="display">{m.name}</b><small>{m.line}</small></span>
              </Link>
            )
          })}
        </div>
      </section>
      {rows.map((r) => <Row key={r.id} title={r.title} line={r.line || undefined} href={r.href}>{r.films.map((f) => <FilmCard key={f.id} film={f} genre={genreOf(f)} />)}</Row>)}
      <section className="row wrap">
        <header className="row-head flat"><div><h2>Travel in time</h2><p>From the first moving pictures to today</p></div></header>
        <div className="chips big">{decades.map((d) => <Link key={d} href={`/browse?decade=${d}&sort=oldest`} className="chip">{d}s<small>{cards.filter((f) => decade(f.year) === d).length}</small></Link>)}</div>
      </section>
      <section className="row wrap">
        <header className="row-head flat"><div><h2>Every category</h2><p>{tree.genres.length} genres, {tree.genres.reduce((n, g) => n + g.branches.length, 0)} kinds of film inside them</p></div><Link href="/categories" className="btn small">See them all</Link></header>
        <div className="chips big">{tree.genres.map((g) => <Link key={g.id} href={`/browse?genre=${g.id}`} className="chip">{g.name}<small>{cards.filter((f) => f.genres.includes(g.id)).length}</small></Link>)}</div>
      </section>
    </>
  )
}
