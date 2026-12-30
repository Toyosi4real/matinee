import { titles } from '@/lib/titles'
import { tmdb } from '@/tmdb/api'
import { hasKey } from '@/tmdb/api/config'

export interface TrailerItem { id: number; type: 'movie' | 'tv'; name: string; year: string; overview: string; key: string }

/** Official trailers of this week's most watched films, for the Moments feed. */
export async function GET(): Promise<Response> {
  if (!hasKey) return Response.json([])
  try {
    const list = titles((await tmdb.trending.movie({ time: 'week' })).results, 'movie').slice(0, 14)
    const found = await Promise.all(list.map(async (t): Promise<TrailerItem | null> => {
      // One film whose trailer cannot be looked up is left out. It must not empty the whole feed.
      const clips = (await tmdb.movie.videos({ id: String(t.id) }).then((r) => r.results, () => [])).filter((v) => v.site === 'YouTube' && v.type === 'Trailer' && /^[\w-]{6,20}$/.test(v.key))
      const best = clips.find((v) => (v as { official?: boolean }).official) ?? clips[0]
      return best ? { id: t.id, type: 'movie', name: t.name, year: t.year, overview: t.overview, key: best.key } : null
    }))
    return Response.json(found.filter(Boolean), { headers: { 'Cache-Control': 'public, max-age=1800' } })
  } catch { return Response.json({ error: 'TMDB did not answer' }, { status: 502 }) }
}
