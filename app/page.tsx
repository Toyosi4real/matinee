import Link from 'next/link'
import { FilmCard } from '@/components/card'
import { Hero, type Feature } from '@/components/hero'
import { NewHero } from '@/components/new-hero'
import { Personal } from '@/components/personal'
import { Row } from '@/components/row'
import { Still } from '@/components/still'
import { TrendingRows } from '@/components/trending'
import { cards, cardById, films, tree } from '@/lib/catalogue'
import { decade, type Card } from '@/lib/film'
import { namer } from '@/lib/names'
import { newFeatures } from '@/lib/new-hero'

export const revalidate = 3600

const name = namer(tree)
const genreOf = (f: Card): string | undefined => (f.genres[0] ? name('genre', f.genres[0]) : undefined)
const SHELVES: { title: string; line: string; href: string; test: (f: Card) => boolean }[] = [
  { title: 'Shadows and bad choices', line: 'Film noir, in full', href: '/browse?branch=film-noir', test: (f) => f.branches.includes('film-noir') },
  { title: 'Lights off', line: 'Vampires, monsters and old dark houses', href: '/browse?genre=horror', test: (f) => f.genres.includes('horror') },
  { title: 'Pure slapstick', line: 'Chaplin, Keaton, Lloyd and friends', href: '/browse?branch=slapstick', test: (f) => f.branches.includes('slapstick') },
  { title: 'Rockets, robots and rays', line: 'Science fiction before computers drew it', href: '/browse?genre=science-fiction', test: (f) => f.genres.includes('science-fiction') },
  { title: 'Ten minutes or less', line: 'Whole films, shorter than a coffee break', href: '/browse?length=moment&length=short&sort=popular', test: (f) => f.minutes <= 10 },
  { title: 'Drawn by hand', line: 'Cartoons and animation pioneers', href: '/browse?genre=animation', test: (f) => f.genres.includes('animation') },
  { title: 'Out west', line: 'Outlaws, sheriffs and open country', href: '/browse?genre=western', test: (f) => f.genres.includes('western') },
  { title: 'Crime does not pay', line: 'Gangsters, heists and detectives', href: '/browse?genre=crime', test: (f) => f.genres.includes('crime') && !f.branches.includes('film-noir') },
  { title: 'The real world', line: 'Documentaries and the very first films', href: '/browse?genre=documentary', test: (f) => f.genres.includes('documentary') },
  { title: 'Soviet cinema', line: 'Montage, comedy and fairy tales', href: '/browse?country=Soviet+Union', test: (f) => f.countries.includes('Soviet Union') },
]

export default async function Home() {
  const fresh = await newFeatures()
  // A different set of films leads the page each day.
  const day = Math.floor(Date.now() / 86_400_000)
  const worthy = films.filter((f) => f.minutes >= 40 && f.video.height >= 360 && f.summary.length > 140 && !f.note && f.genres.length > 0).slice(0, 30)
  const features: Feature[] = Array.from({ length: Math.min(5, worthy.length) }, (_, i) => worthy[(day * 5 + i) % worthy.length]!).map((f) => ({ film: cardById.get(f.id)!, summary: f.summary, genre: name('genre', f.genres[0]!) }))
  const used = new Set(features.map((f) => f.film.id))
  const take = (test: (f: Card) => boolean, count = 16): Card[] => {
    const all = cards.filter(test)
    const fresh = all.filter((f) => !used.has(f.id)).slice(0, count)
    const list = fresh.length >= 6 ? fresh : all.slice(0, count)
    list.forEach((f) => used.add(f.id))
    return list
  }
  const celebrated = take(() => true, 18)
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
      {SHELVES.map((s) => { const list = take(s.test); return list.length >= 4 && <Row key={s.title} title={s.title} line={s.line} href={s.href}>{list.map((f) => <FilmCard key={f.id} film={f} genre={genreOf(f)} />)}</Row> })}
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
