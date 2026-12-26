import { tmdb } from '@/tmdb/api'
import { api } from '@/tmdb/api/api'
import { tree } from './catalogue.ts'

/** Our category tree speaks TMDB: genres by number, branches by keyword. */
export async function keywordIds(branches: string[]): Promise<string[]> {
  const words = tree.genres.flatMap((g) => g.branches).filter((b) => branches.includes(b.id)).map((b) => b.keyword)
  const found = await Promise.all(words.map(async (query) => {
    const { results } = await api.fetcher<{ results: { id: number; name: string }[] }>({ endpoint: 'search/keyword', params: { query } }, { next: { revalidate: 86400 } })
    return results.find((r) => r.name.toLowerCase() === query.toLowerCase())?.id ?? results[0]?.id
  }))
  return found.filter((id) => id !== undefined).map(String)
}

/** Television has its own, shorter genre list. */
const TV: Record<number, number> = { 28: 10759, 12: 10759, 878: 10765, 14: 10765, 10752: 10768, 53: 9648, 27: 9648, 36: 10768 }
const NONE_ON_TV = new Set([10749, 10402])

export interface NewQuery { type: 'movie' | 'tv'; genre?: string; branch?: string[]; from?: string; to?: string; language?: string; rating?: string; length?: string; sort?: string; page?: string }
export const NEW_SORTS = { popular: 'Most popular', rated: 'Highest rated', newest: 'Newest first', oldest: 'Oldest first', votes: 'Most reviewed', az: 'Title A to Z' } as const

export async function discover(q: NewQuery) {
  const tv = q.type === 'tv'
  const genre = tree.genres.find((g) => g.id === q.genre)
  const ids = (genre?.tmdb ?? []).filter((id) => !tv || !NONE_ON_TV.has(id)).map((id) => (tv ? TV[id] ?? id : id))
  const date = tv ? 'first_air_date' : 'primary_release_date'
  const today = new Date().toISOString().slice(0, 10)
  const sort = { popular: 'popularity.desc', rated: 'vote_average.desc', newest: `${date}.desc`, oldest: `${date}.asc`, votes: 'vote_count.desc', az: tv ? 'original_name.asc' : 'original_title.asc' }[q.sort ?? 'popular'] ?? 'popularity.desc'
  const words = [...(q.branch ?? [])]
  // Sport and experimental film are not TMDB genres, so all of their branches together stand in for them.
  if (genre && ids.length === 0 && words.length === 0) words.push(...genre.branches.map((b) => b.id))
  const [min, max] = { short: ['1', '60'], feature: ['60', '120'], long: ['120', '600'] }[q.length ?? ''] ?? []
  const params: Record<string, string | undefined> = {
    page: String(Math.min(500, Math.max(1, Math.trunc(Number(q.page)) || 1))), sort_by: sort, include_adult: 'false', with_genres: [...new Set(ids)].join('|') || undefined,
    with_keywords: words.length ? (await keywordIds(words)).join('|') || undefined : undefined,
    with_original_language: q.language, 'vote_average.gte': q.rating, 'with_runtime.gte': min, 'with_runtime.lte': max,
    // Without a minimum, "highest rated" is a list of films that one person has seen.
    'vote_count.gte': q.sort === 'rated' || q.rating ? '200' : q.sort === 'newest' || q.sort === 'oldest' ? '10' : undefined,
    [`${date}.gte`]: q.from ? `${q.from}-01-01` : undefined, [`${date}.lte`]: q.to ? `${q.to}-12-31` : q.sort === 'newest' ? today : undefined,
  }
  return tv ? tmdb.discover.tv(params as never) : tmdb.discover.movie(params as never)
}
