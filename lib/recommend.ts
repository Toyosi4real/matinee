import { decade, type Card } from './film.ts'

export interface Taste { liked: string[]; disliked: string[]; watched: string[] }
export interface Pick { film: Card; because: { film: Card; share: string } }

const RARE = (n: number, all: number): number => Math.log(all / (1 + n))
type Trait = [kind: string, value: string, weight: number]
const listTraits = (f: Card): Trait[] => [
  ...f.directors.map((v): Trait => ['director', v, 1.6]), ...f.cast.slice(0, 4).map((v): Trait => ['actor', v, 1]),
  ...f.branches.map((v): Trait => ['branch', v, 1]), ...f.genres.map((v): Trait => ['genre', v, 0.35]),
  ...f.studios.map((v): Trait => ['studio', v, 0.3]), ...f.countries.map((v): Trait => ['country', v, 0.2]), ['decade', String(decade(f.year)), 0.25],
]

/** A film's traits and the set of their names, and how many films have each. Both stay the same as long as the films do, so they are worked out once. */
interface Known { list: [key: string, trait: Trait][]; keys: Set<string> }
const traitsKnown = new WeakMap<Card, Known>()
function traits(f: Card): Known {
  let t = traitsKnown.get(f)
  if (!t) { const list = listTraits(f).map((x): [string, Trait] => [`${x[0]}:${x[1]}`, x]); t = { list, keys: new Set(list.map(([k]) => k)) }; traitsKnown.set(f, t) }
  return t
}
const tallies = new WeakMap<Card[], Map<string, number>>()
function tally(all: Card[]): Map<string, number> {
  let seen = tallies.get(all)
  if (!seen) { seen = new Map(); for (const f of all) for (const [k] of traits(f).list) seen.set(k, (seen.get(k) ?? 0) + 1); tallies.set(all, seen) }
  return seen
}

/** What two films share, rarest first, scored so that a shared director counts for more than a shared country. */
export function similarity(all: Card[]): (a: Card, b: Card) => { score: number; share: Trait | null } {
  const seen = tally(all)
  return (a, b) => {
    const own = traits(a).keys
    let score = 0
    let share: Trait | null = null
    let best = 0
    for (const [key, t] of traits(b).list) {
      if (!own.has(key)) continue
      const worth = t[2] * RARE(seen.get(key)!, all.length)
      score += worth
      if (worth > best) { best = worth; share = t }
    }
    return { score, share }
  }
}

/** Films like the ones you enjoyed. Each one names the film and the detail that led to it. */
export function recommend(all: Card[], taste: Taste, names: (kind: string, value: string) => string, count = 12): Pick[] {
  const by = new Map(all.map((f) => [f.id, f]))
  const known = new Set([...taste.liked, ...taste.disliked, ...taste.watched])
  const good = [...new Set([...taste.liked, ...taste.watched.filter((id) => !taste.disliked.includes(id))])].map((id) => by.get(id)).filter((f) => f !== undefined).slice(0, 25)
  const bad = taste.disliked.map((id) => by.get(id)).filter((f) => f !== undefined).slice(0, 25)
  if (good.length === 0) return []
  const like = similarity(all)
  const ranked = all.filter((f) => !known.has(f.id)).map((film) => {
    let top = { score: 0, share: null as Trait | null, film: good[0]! }
    let sum = 0
    for (const g of good) {
      const s = like(g, film)
      const weight = taste.liked.includes(g.id) ? 1 : 0.6
      sum += s.score * weight * 0.25
      if (s.score * weight > top.score) top = { score: s.score * weight, share: s.share, film: g }
    }
    const against = bad.reduce((n, b) => Math.max(n, like(b, film).score), 0)
    return { film, top, score: top.score + sum / Math.sqrt(good.length) - against * 0.6 + Math.log(1 + film.fame) * 0.5 }
  }).filter((x) => x.top.share && x.score > 0).sort((a, b) => b.score - a.score)
  // One director or one liked film must not fill the whole row.
  const used = new Map<string, number>()
  const out: Pick[] = []
  for (const x of ranked) {
    const keys = [`f:${x.top.film.id}`, ...x.film.directors.map((d) => `d:${d}`)]
    if (keys.some((k) => (used.get(k) ?? 0) >= (k[0] === 'd' ? 2 : Math.max(3, Math.ceil(count / good.length))))) continue
    keys.forEach((k) => used.set(k, (used.get(k) ?? 0) + 1))
    out.push({ film: x.film, because: { film: x.top.film, share: names(x.top.share![0], x.top.share![1]) } })
    if (out.length === count) break
  }
  return out
}

export function alike(all: Card[], film: Card, names: (kind: string, value: string) => string, count = 12): Pick[] {
  const like = similarity(all)
  return all.filter((f) => f.id !== film.id).map((f) => ({ f, ...like(film, f) })).filter((x) => x.share).sort((a, b) => b.score + Math.log(1 + b.f.fame) * 0.4 - (a.score + Math.log(1 + a.f.fame) * 0.4)).slice(0, count)
    .map((x) => ({ film: x.f, because: { film, share: names(x.share![0], x.share![1]) } }))
}
