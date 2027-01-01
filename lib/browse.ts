import { decade, type Card } from './film.ts'

/** Choices that can hold several values. Values in one group widen the list ("or"); groups narrow each other ("and"). */
export const GROUPS = ['genre', 'branch', 'mood', 'decade', 'country', 'language', 'length', 'kind', 'studio', 'director', 'actor'] as const
export type Group = (typeof GROUPS)[number]

export const SORTS = {
  popular: 'Most popular', newest: 'Newest first', oldest: 'Oldest first', longest: 'Longest first', shortest: 'Shortest first', az: 'Title A to Z', za: 'Title Z to A', director: 'Director', surprise: 'Surprise me',
} as const
export type Sort = keyof typeof SORTS
export const ARRANGE = { none: 'One list', decade: 'Decade', genre: 'Genre', country: 'Country', director: 'Director', length: 'Length' } as const
export type Arrange = keyof typeof ARRANGE

export const LENGTHS = [
  { id: 'moment', name: 'Under 5 minutes', min: 0, max: 4 }, { id: 'short', name: '5 to 20 minutes', min: 5, max: 20 }, { id: 'medium', name: '20 to 60 minutes', min: 21, max: 59 },
  { id: 'feature', name: '1 to 2 hours', min: 60, max: 120 }, { id: 'long', name: 'Over 2 hours', min: 121, max: Infinity },
] as const
export const KINDS = [
  { id: 'silent', name: 'Silent', test: (f: Card) => f.silent }, { id: 'sound', name: 'With sound', test: (f: Card) => !f.silent },
  { id: 'colour', name: 'In colour', test: (f: Card) => f.colour }, { id: 'mono', name: 'Black and white', test: (f: Card) => !f.colour },
  { id: 'subtitles', name: 'Has subtitles', test: (f: Card) => f.subtitles }, { id: 'sharp', name: 'HD picture', test: (f: Card) => f.sharp },
] as const

export interface Query { text: string; picks: Record<Group, string[]>; sort: Sort; arrange: Arrange; seed: number }
export const emptyQuery = (): Query => ({ text: '', picks: Object.fromEntries(GROUPS.map((g) => [g, []])) as unknown as Record<Group, string[]>, sort: 'popular', arrange: 'none', seed: 1 })

/** Every value a film has in a group. */
export function values(film: Card, group: Group): string[] {
  switch (group) {
    case 'genre': return film.genres
    case 'branch': return film.branches
    case 'mood': return film.moods
    case 'decade': return [String(decade(film.year))]
    case 'country': return film.countries
    case 'language': return film.silent ? [] : film.languages
    case 'length': return LENGTHS.filter((l) => film.minutes >= l.min && film.minutes <= l.max).map((l) => l.id)
    case 'kind': return KINDS.filter((k) => k.test(film)).map((k) => k.id)
    case 'studio': return film.studios
    case 'director': return film.directors
    case 'actor': return film.cast
  }
}

/** "Silent" and "in colour" describe different things, so kinds must all hold. Everything else is any-of. */
const holds = (film: Card, group: Group, picked: string[]): boolean => {
  if (picked.length === 0) return true
  const own = values(film, group)
  return group === 'kind' ? picked.every((p) => own.includes(p)) : picked.some((p) => own.includes(p))
}

/** Letters that are not a plain letter with a mark on it, so taking the marks off leaves them as they are. */
const LETTERS: Record<string, string> = { ø: 'o', æ: 'ae', œ: 'oe', ß: 'ss', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' }
export const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[øæœßłđðþı]/g, (c) => LETTERS[c]!).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** The same with apostrophes closed up, for people who type "devils needle" or "obrien". */
const closed = (s: string): string => fold(s.replace(/['’ʼ`]/g, ''))

/** The words of a film, made plain. Worked out once per film: doing it again for 3,000 films at every letter typed was nearly all the time a search took. */
export interface Words { names: string[]; title: string; people: string; rest: string }
const known = new WeakMap<Card, Words>()
export function wordsOf(film: Card): Words {
  let w = known.get(film)
  if (!w) {
    const names = [fold(film.title), closed(film.title)]
    const credits = [...film.directors, ...film.cast].join(' ')
    w = {
      names, title: names.join(' '), people: `${fold(credits)} ${closed(credits)}`,
      rest: fold([...film.genres, ...film.branches, ...film.countries, ...film.studios, String(film.year), ...(film.silent ? ['silent'] : film.languages), `${decade(film.year)}s`].join(' ')),
    }
    known.set(film, w)
  }
  return w
}

/** Words people put around what they are looking for: "horror movies", "films by chaplin". A film need not have them, as long as it has the rest. */
const AROUND = new Set(['film', 'films', 'movie', 'movies', 'by', 'with', 'from', 'starring'])

/** One of several: "westerns" are filed under "western", "comedies" under "comedy". */
const single = (word: string): string => (word.length < 5 ? word : word.replace(/ies$/, 'y').replace(/([^s])s$/, '$1'))

/** How well a film answers a search. 0 means not at all. Every word has to be found somewhere. No search at all suits every film; one of punctuation only suits none. */
export function score(film: Card, text: string): number {
  const wanted = fold(text)
  if (!wanted) return text.trim() ? 0 : 1
  const { names, title, people, rest } = wordsOf(film)
  if (names.includes(wanted)) return 1000 + film.fame
  let total = names.some((n) => n.startsWith(wanted)) ? 300 : title.includes(wanted) ? 150 : people.includes(wanted) ? 120 : 0
  let found = false
  for (const word of wanted.split(' ')) {
    const at = (where: string, w = word): boolean => where.startsWith(w) || where.includes(` ${w}`)
    const best = at(title) ? 40 : at(people) ? 25 : at(rest) || at(rest, single(word)) ? 10 : 0
    if (best > 0) found = true
    else if (!AROUND.has(word)) return 0
    total += best
  }
  return found ? total + Math.min(film.fame, 60) / 2 : 0
}

const noise = (id: string, seed: number): number => {
  let h = seed * 2654435761
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return (h ^ (h >>> 13)) >>> 0
}
/** The place of every film in the alphabet, "The", "A" and "An" apart. Comparing two titles properly is slow, and every sort falls back on it for films that are level, so the whole list is put in order once. */
const places = new WeakMap<Card, number>()
const alphabet = new Intl.Collator('en', { numeric: true })
function shelve(films: Card[]): void {
  if (films.every((f) => places.has(f))) return
  films.map((film) => ({ film, title: film.title.replace(/^(the|a|an) /i, '') })).sort((a, b) => alphabet.compare(a.title, b.title)).forEach((x, i, all) => {
    const last = all[i - 1]
    places.set(x.film, last && alphabet.compare(last.title, x.title) === 0 ? places.get(last.film)! : i)
  })
}
const byTitle = (a: Card, b: Card): number => places.get(a)! - places.get(b)!
const ORDER: Record<Sort, (seed: number) => (a: Card, b: Card) => number> = {
  popular: () => (a, b) => b.fame - a.fame, newest: () => (a, b) => b.year - a.year, oldest: () => (a, b) => a.year - b.year,
  longest: () => (a, b) => b.minutes - a.minutes, shortest: () => (a, b) => a.minutes - b.minutes, az: () => byTitle, za: () => (a, b) => byTitle(b, a),
  director: () => (a, b) => (a.directors[0] ?? '\uffff').localeCompare(b.directors[0] ?? '\uffff') || a.year - b.year,
  surprise: (seed) => (a, b) => noise(a.id, seed) - noise(b.id, seed),
}

export interface Result { films: Card[]; counts: Record<Group, Map<string, number>>; total: number }

export function browse(all: Card[], q: Query): Result {
  shelve(all)
  const counts = Object.fromEntries(GROUPS.map((g) => [g, new Map<string, number>()])) as Record<Group, Map<string, number>>
  const films: Card[] = []
  const scores = new Map<string, number>()
  for (const film of all) {
    if (q.text) {
      const s = score(film, q.text)
      if (s === 0) continue
      scores.set(film.id, s)
    }
    const failed = GROUPS.filter((g) => !holds(film, g, q.picks[g]))
    if (failed.length === 0) films.push(film)
    // A group's numbers ignore its own choices, so they say what picking another value would add.
    for (const g of GROUPS) {
      if (failed.length > 1 || (failed.length === 1 && failed[0] !== g)) continue
      if (g === 'kind' && failed.length === 1) continue
      for (const v of values(film, g)) counts[g].set(v, (counts[g].get(v) ?? 0) + 1)
    }
  }
  const order = ORDER[q.sort](q.seed)
  if (q.text && q.sort === 'popular') films.sort((a, b) => scores.get(b.id)! - scores.get(a.id)!)
  else films.sort((a, b) => order(a, b) || b.fame - a.fame || byTitle(a, b))
  return { films, counts, total: films.length }
}

export interface Shelf { id: string; films: Card[] }
/** Splits a sorted list into shelves. A film can stand on several, for example when it has two genres. */
export function arrange(films: Card[], how: Arrange): Shelf[] {
  if (how === 'none') return [{ id: '', films }]
  const shelves = new Map<string, Card[]>()
  for (const f of films) for (const v of values(f, how).length ? values(f, how) : ['']) (shelves.get(v) ?? shelves.set(v, []).get(v)!).push(f)
  const list = [...shelves].map(([id, films]) => ({ id, films }))
  const position = LENGTHS.map((l) => l.id as string)
  return list.sort((a, b) => Number(a.id === '') - Number(b.id === '') || (how === 'decade' ? Number(b.id) - Number(a.id) : how === 'length' ? position.indexOf(a.id) - position.indexOf(b.id) : b.films.length - a.films.length))
}

export function toParams(q: Query): string {
  const p = new URLSearchParams()
  if (q.text.trim()) p.set('q', q.text.trim())
  for (const g of GROUPS) for (const v of q.picks[g]) p.append(g, v)
  if (q.sort !== 'popular') p.set('sort', q.sort)
  if (q.sort === 'surprise') p.set('seed', String(q.seed))
  if (q.arrange !== 'none') p.set('by', q.arrange)
  return p.toString()
}
export function fromParams(p: URLSearchParams): Query {
  const q = emptyQuery()
  q.text = (p.get('q') ?? '').slice(0, 120)
  for (const g of GROUPS) q.picks[g] = [...new Set(p.getAll(g).filter((v) => v.length > 0 && v.length < 120))].slice(0, 30)
  const sort = p.get('sort'); if (sort && Object.hasOwn(SORTS, sort)) q.sort = sort as Sort
  const by = p.get('by'); if (by && Object.hasOwn(ARRANGE, by)) q.arrange = by as Arrange
  q.seed = Math.abs(Math.trunc(Number(p.get('seed')))) || 1
  return q
}
export const toggle = (q: Query, group: Group, value: string): Query => ({ ...q, picks: { ...q.picks, [group]: q.picks[group].includes(value) ? q.picks[group].filter((v) => v !== value) : [...q.picks[group], value] } })
export const picked = (q: Query): { group: Group; value: string }[] => GROUPS.flatMap((group) => q.picks[group].map((value) => ({ group, value })))
