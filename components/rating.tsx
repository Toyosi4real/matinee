import { tmdb } from '@/tmdb/api'
import { hasKey } from '@/tmdb/api/config'

/** The public's score for a film, when a TMDB key is set and enough people have voted. */
export async function Rating({ id }: { id: number }) {
  if (!hasKey) return null
  const film = await tmdb.movie.detail({ id: String(id) }).catch(() => null)
  if (!film || film.vote_count < 20) return null
  return <span className="rating" title={`${film.vote_count.toLocaleString('en')} votes on TMDB`}>★ {film.vote_average.toFixed(1)}</span>
}
