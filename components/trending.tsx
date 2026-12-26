import { titles } from '@/lib/titles'
import { tmdb } from '@/tmdb/api'
import { hasKey } from '@/tmdb/api/config'
import { Row } from './row'
import { TitleCard } from './title-card'

/** What the world is watching this week. Shown only when a TMDB key is set and TMDB answers. */
export async function TrendingRows() {
  if (!hasKey) return null
  const [films, shows] = await Promise.all([tmdb.trending.movie({ time: 'week' }), tmdb.trending.tv({ time: 'week' })]).catch(() => [null, null])
  if (!films || !shows) return null
  return (
    <>
      <Row title="New films everyone is talking about" line="Trailers, cast and where to watch them" href="/new">{titles(films.results, 'movie').slice(0, 18).map((t) => <TitleCard key={t.id} title={t} />)}</Row>
      <Row title="Series of the week" line="Seasons, episodes and where they stream" href="/new?type=tv">{titles(shows.results, 'tv').slice(0, 18).map((t) => <TitleCard key={t.id} title={t} />)}</Row>
    </>
  )
}
