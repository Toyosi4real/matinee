/** The few facts about a new film or series that a card needs. */
export interface Title { id: number; type: 'movie' | 'tv'; name: string; year: string; poster: string | null; backdrop: string | null; rating: number; votes: number; overview: string }
export interface Raw { id: number; media_type?: string; title?: string; name?: string; release_date?: string; first_air_date?: string; poster_path?: string | null; backdrop_path?: string | null; vote_average?: number; vote_count?: number; popularity?: number; overview?: string; adult?: boolean }

export const toTitle = (r: Raw, type?: 'movie' | 'tv'): Title => ({
  id: r.id, type: type ?? (r.media_type === 'tv' ? 'tv' : 'movie'), name: r.title ?? r.name ?? 'Untitled', year: (r.release_date ?? r.first_air_date ?? '').slice(0, 4),
  poster: r.poster_path ?? null, backdrop: r.backdrop_path ?? null, rating: r.vote_average ?? 0, votes: r.vote_count ?? 0, overview: r.overview ?? '',
})
export const titles = (list: Raw[] | undefined, type?: 'movie' | 'tv'): Title[] => (list ?? []).filter((r) => !r.adult && (type || r.media_type === 'movie' || r.media_type === 'tv')).map((r) => toTitle(r, type))
export const image = (path: string, size: 'w185' | 'w342' | 'w500' | 'w780' | 'w1280' | 'h632' | 'w92'): string => `https://image.tmdb.org/t/p/${size}${path}`
