/** One free film, as catalogue/build.py writes it. */
export interface Film {
  id: string; title: string; year: number; minutes: number
  genres: string[]; branches: string[]; moods: string[]
  countries: string[]; languages: string[]; silent: boolean; colour: boolean
  directors: string[]; cast: string[]; writers: string[]; music: string[]; studios: string[]; basedOn: string[]; places: string[]
  note: string; fame: number; tmdb: number | null; wikipedia: string | null; summary: string
  video: { file: string; original: string | null; sizes: [height: number, url: string][]; width: number; height: number; seconds: number; licence: string; subtitles: { lang: string; label: string; src: string }[] }
  art: Art | null
}
export interface Art { file: string; w: number; h: number; poster: boolean; url: string }

/** What a card and the browse page need. Small enough to send the whole catalogue to the browser once. */
export type Card = Pick<Film, 'id' | 'title' | 'year' | 'minutes' | 'genres' | 'branches' | 'moods' | 'countries' | 'languages' | 'silent' | 'colour' | 'directors' | 'studios' | 'fame'> & {
  cast: string[]; subtitles: boolean; clip: string | null; seconds: number; sharp: boolean; art: Pick<Art, 'url' | 'w' | 'h'> | null
}
/** Every video address starts with this, so cards leave it out. */
export const COMMONS = 'https://upload.wikimedia.org/wikipedia/commons/'
/** The lightest version that still looks good in a card. */
export const small = (f: Film): string | null => (f.video.sizes.find(([p]) => p >= 240) ?? f.video.sizes.at(-1))?.[1] ?? f.video.original
/** A moment worth showing: past the opening titles, well before the ending. */
export const moment = (seconds: number, part = 0.34): number => Math.floor(seconds * part)
export const toCard = (f: Film): Card => ({
  id: f.id, title: f.title, year: f.year, minutes: f.minutes, genres: f.genres, branches: f.branches, moods: f.moods, countries: f.countries, languages: f.languages,
  silent: f.silent, colour: f.colour, directors: f.directors, studios: f.studios, fame: f.fame, cast: f.cast.slice(0, 6),
  subtitles: f.video.subtitles.length > 0, clip: small(f)?.replace(COMMONS, '') ?? null, seconds: f.video.seconds, sharp: f.video.height >= 700, art: f.art && { url: f.art.url, w: f.art.w, h: f.art.h },
})

export interface Tree {
  genres: { id: string; name: string; tmdb: number[]; branches: { id: string; name: string; keyword: string }[] }[]
  moods: { id: string; name: string; line: string; branches: string[] }[]
}

export const runtime = (minutes: number): string => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`)
export const decade = (year: number): number => Math.floor(year / 10) * 10

/** The picture for a film: one frame from it, taken at `part` of the way through. */
export const still = (film: { id: string; seconds: number }, width: 330 | 500 | 960 | 1280 = 500, part = 0.34): string => `/api/still?film=${film.id}&t=${moment(film.seconds, part)}&w=${width}`
export const clock = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds))
  const two = (n: number): string => String(n).padStart(2, '0')
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`
}
