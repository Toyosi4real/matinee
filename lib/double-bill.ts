import type { Card } from './film.ts'

export interface Wanted { genres: string[]; people: string[]; ids?: string[] }
export interface Pairing { film: Card; why: string }

/**
 * The free classic that goes best with a new film, for an evening of two.
 * A film the new one is directly connected to comes first, then a shared director or actor, then the same kinds of film.
 * Long enough to be a real half of the evening, and well known enough to be worth it.
 */
export function pairFor(all: Card[], wanted: Wanted, names: (genre: string) => string): Pairing | null {
  const people = new Set(wanted.people.map((p) => p.toLowerCase()))
  const direct = new Set(wanted.ids ?? [])
  let best: (Pairing & { score: number }) | null = null
  for (const film of all) {
    if (film.minutes < 45) continue
    const person = [...film.directors, ...film.cast].find((p) => people.has(p.toLowerCase()))
    const shared = film.genres.filter((g) => wanted.genres.includes(g))
    const known = Math.min(1, film.fame / 60)
    let score = 0
    let why = ''
    if (direct.has(film.id)) { score = 10; why = 'Audiences of the new film go back to this one' }
    else if (person) { score = 6; why = `${person} is in the credits of both` }
    else if (shared.length > 0) { score = shared.length + (shared[0] === wanted.genres[0] ? 1 : 0); why = `Both are ${shared.slice(0, 2).map(names).join(' and ').toLowerCase()} films, made generations apart` }
    else continue
    score += known * 2
    if (!best || score > best.score) best = { film, why, score }
  }
  return best && { film: best.film, why: best.why }
}
