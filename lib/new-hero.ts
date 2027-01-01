import type { NewFeature } from '@/components/new-hero'
import { tmdb } from '@/tmdb/api'
import { hasKey } from '@/tmdb/api/config'
import { titles } from './titles.ts'

/** This week's most watched new films that have a wide picture and a summary, with their official trailers. */
export async function newFeatures(count = 6): Promise<NewFeature[]> {
  if (!hasKey) return []
  try {
    const [week, { genres }] = await Promise.all([tmdb.trending.movie({ time: 'week' }), tmdb.genres.movie()])
    const names = new Map(genres.map((g) => [g.id, g.name]))
    const picked = week.results.map((r, i) => ({ r, rank: i + 1 })).filter(({ r }) => !r.adult && r.backdrop_path && r.overview).slice(0, count)
    return await Promise.all(picked.map(async ({ r, rank }) => {
      const clips = await tmdb.movie.videos({ id: String(r.id) }).then((v) => v.results.filter((c) => c.site === 'YouTube' && /^[\w-]{6,20}$/.test(c.key)), () => [])
      const trailer = clips.find((c) => c.type === 'Trailer' && (c as { official?: boolean }).official) ?? clips.find((c) => c.type === 'Trailer') ?? clips.find((c) => c.type === 'Teaser')
      return { rank, title: titles([r], 'movie')[0]!, trailer: trailer?.key ?? null, genres: r.genre_ids.map((id) => names.get(id)).filter((n) => n !== undefined) }
    }))
  } catch { return [] }
}
