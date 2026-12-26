import type { Metadata } from 'next'
import Link from 'next/link'
import { Setup } from '@/components/setup'
import { TitleCard } from '@/components/title-card'
import { tree } from '@/lib/catalogue'
import { discover, NEW_SORTS } from '@/lib/new-films'
import { titles } from '@/lib/titles'
import { TmdbError } from '@/tmdb/api/api'
import { hasKey } from '@/tmdb/api/config'

export const metadata: Metadata = { title: 'New films and series', description: 'New films and television, sorted into the same deep categories as the free films.' }
type Params = { type?: string; genre?: string; branch?: string | string[]; from?: string; to?: string; language?: string; rating?: string; length?: string; sort?: string; page?: string }
const LANGUAGES = { en: 'English', fr: 'French', es: 'Spanish', de: 'German', it: 'Italian', ja: 'Japanese', ko: 'Korean', zh: 'Chinese', hi: 'Hindi', pt: 'Portuguese', ru: 'Russian', yo: 'Yoruba', ar: 'Arabic', tr: 'Turkish', sv: 'Swedish', da: 'Danish' }
const year = new Date().getFullYear()
const ERAS: [string, string, string][] = [['This year', String(year), String(year)], ['Last 5 years', String(year - 4), String(year)], ['2010s', '2010', '2019'], ['2000s', '2000', '2009'], ['1990s', '1990', '1999'], ['1980s', '1980', '1989'], ['1970s', '1970', '1979'], ['Before 1970', '1900', '1969']]

export default async function NewPage({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams
  if (!hasKey) return <Setup />
  const type = p.type === 'tv' ? 'tv' : 'movie'
  const genre = tree.genres.find((g) => g.id === p.genre)
  const branch = [p.branch ?? []].flat().filter((b) => genre?.branches.some((x) => x.id === b))
  const ok = (v: string | undefined, re: RegExp): string | undefined => (v && re.test(v) ? v : undefined)
  const q = { type, genre: genre?.id, branch, from: ok(p.from, /^\d{4}$/), to: ok(p.to, /^\d{4}$/), language: ok(p.language, /^[a-z]{2}$/), rating: ok(p.rating, /^[5-9]$/), length: ok(p.length, /^(short|feature|long)$/), sort: p.sort && p.sort in NEW_SORTS ? p.sort : 'popular', page: p.page } as const
  let data
  try { data = await discover(q) } catch (e) { return <Setup problem={e instanceof TmdbError ? e.status : 503} /> }
  const list = titles(data.results, type)
  const page = data.page
  const pages = Math.min(500, data.total_pages)
  // Every control is a plain link, so the page works without scripts and each view can be shared.
  const link = (change: Record<string, string | string[] | undefined>): string => {
    const next = new URLSearchParams()
    const all: Record<string, string | string[] | undefined> = { type: type === 'tv' ? 'tv' : undefined, genre: q.genre, branch: q.branch, from: q.from, to: q.to, language: q.language, rating: q.rating, length: q.length, sort: q.sort === 'popular' ? undefined : q.sort, ...change }
    for (const [k, v] of Object.entries(all)) for (const x of [v ?? []].flat()) next.append(k, x)
    const s = next.toString()
    return s ? `/new?${s}` : '/new'
  }
  const flip = (b: string): string[] => (branch.includes(b) ? branch.filter((x) => x !== b) : [...branch, b])
  return (
    <div className="wrap newpage">
      <header className="page-head">
        <p className="eyebrow">Trailers, cast and where to watch</p>
        <h1 className="display">{genre ? `${genre.name}: ` : ''}{type === 'tv' ? 'Series' : 'New films'}</h1>
        <p className="muted">{data.total_results.toLocaleString('en')} {type === 'tv' ? 'series' : 'films'} · page {page} of {pages.toLocaleString('en')}</p>
        <div className="chips" role="tablist"><Link href={link({ type: undefined, page: undefined })} className={`chip${type === 'movie' ? ' on' : ''}`}>Films</Link><Link href={link({ type: 'tv', page: undefined, length: undefined })} className={`chip${type === 'tv' ? ' on' : ''}`}>Series</Link></div>
      </header>
      <div className="filters">
        <div><b>Genre</b><div className="chips"><Link href={link({ genre: undefined, branch: undefined })} className={`chip${genre ? '' : ' on'}`}>All</Link>{tree.genres.map((g) => <Link key={g.id} href={link({ genre: g.id, branch: undefined })} className={`chip${genre?.id === g.id ? ' on' : ''}`}>{g.name}</Link>)}</div></div>
        {genre && <div><b>Kind of {genre.name.toLowerCase()}</b><div className="chips">{genre.branches.map((b) => <Link key={b.id} href={link({ branch: flip(b.id) })} className={`chip${branch.includes(b.id) ? ' on' : ''}`}>{b.name}</Link>)}</div></div>}
        <div><b>Years</b><div className="chips"><Link href={link({ from: undefined, to: undefined })} className={`chip${q.from ? '' : ' on'}`}>Any</Link>{ERAS.map(([label, from, to]) => <Link key={label} href={link({ from, to })} className={`chip${q.from === from && q.to === to ? ' on' : ''}`}>{label}</Link>)}</div></div>
        <div><b>Rating</b><div className="chips"><Link href={link({ rating: undefined })} className={`chip${q.rating ? '' : ' on'}`}>Any</Link>{['6', '7', '8'].map((r) => <Link key={r} href={link({ rating: r })} className={`chip${q.rating === r ? ' on' : ''}`}>★ {r} and up</Link>)}</div></div>
        {type === 'movie' && <div><b>Length</b><div className="chips"><Link href={link({ length: undefined })} className={`chip${q.length ? '' : ' on'}`}>Any</Link>{[['short', 'Under an hour'], ['feature', '1 to 2 hours'], ['long', 'Over 2 hours']].map(([id, label]) => <Link key={id} href={link({ length: id })} className={`chip${q.length === id ? ' on' : ''}`}>{label}</Link>)}</div></div>}
        <div><b>Language</b><div className="chips"><Link href={link({ language: undefined })} className={`chip${q.language ? '' : ' on'}`}>Any</Link>{Object.entries(LANGUAGES).map(([id, label]) => <Link key={id} href={link({ language: id })} className={`chip${q.language === id ? ' on' : ''}`}>{label}</Link>)}</div></div>
        <div><b>Sort by</b><div className="chips">{Object.entries(NEW_SORTS).map(([id, label]) => <Link key={id} href={link({ sort: id === 'popular' ? undefined : id })} className={`chip${q.sort === id ? ' on' : ''}`}>{label}</Link>)}</div></div>
      </div>
      {list.length === 0 ? <div className="empty"><h2>Nothing matches all of that</h2><p>Remove a choice to widen the list.</p><Link href={link({ branch: undefined, from: undefined, to: undefined, rating: undefined, length: undefined, language: undefined })} className="btn main">Clear the filters</Link></div>
        : <div className="grid posters">{list.map((t) => <TitleCard key={t.id} title={t} />)}</div>}
      {pages > 1 && <nav className="pager" aria-label="Pages">{page > 1 ? <Link href={link({ page: String(page - 1) })} className="btn">Previous</Link> : <span />}<span className="muted">Page {page} of {pages.toLocaleString('en')}</span>{page < pages ? <Link href={link({ page: String(page + 1) })} className="btn main">Next page</Link> : <span />}</nav>}
    </div>
  )
}
