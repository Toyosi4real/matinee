import { fold, score, wordsOf } from './browse.ts'
import type { Card } from './film.ts'

/** How many letters have to be added, dropped, changed or swapped to turn one word into another, or `most + 1` once it is more than that. */
export function distance(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1
  let before: number[] = []
  let last = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1]
      row[j] = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (same ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j]!, before[j - 2]! + 1)
    }
    if (Math.min(...row) > most) return most + 1
    before = last; last = row
  }
  return last[b.length]!
}

/** Every word in the catalogue, with the films that have it and how well known those are. Worked out once, the first time a search finds nothing. */
interface Word { films: Set<Card>; fame: number }
const vocabularies = new WeakMap<Card[], Map<string, Word>>()
function vocabulary(all: Card[]): Map<string, Word> {
  let words = vocabularies.get(all)
  if (!words) {
    words = new Map()
    for (const f of all) {
      const w = wordsOf(f)
      for (const x of new Set(`${w.title} ${w.people} ${w.rest}`.split(' '))) {
        if (x.length < 2) continue
        const known = words.get(x) ?? words.set(x, { films: new Set(), fame: 0 }).get(x)!
        known.films.add(f); known.fame += 1 + f.fame
      }
    }
    vocabularies.set(all, words)
  }
  return words
}

/**
 * What somebody probably meant by a search that found nothing: "nosferatoo" for Nosferatu, "charly chaplin" for Charlie Chaplin.
 * Each word may be off by one letter, or by two when it is long, and what comes back is always a search that finds a film.
 */
export function didYouMean(all: Card[], text: string): string | null {
  const wanted = fold(text)
  if (all.some((f) => score(f, wanted) > 0)) return null
  const asked = wanted.split(' ')
  if (wanted.length < 4 || asked.length > 6) return null
  const words = vocabulary(all)
  const choices = asked.map((word): [string, number][] => {
    const most = word.length < 4 ? 0 : word.length < 6 ? 1 : 2
    const near: [string, number][] = [[word, 0]]
    if (most > 0) for (const w of words.keys()) { const d = distance(word, w, most); if (d > 0 && d <= most) near.push([w, d]) }
    return near.sort((a, b) => a[1] - b[1] || (words.get(b[0])?.fame ?? 0) - (words.get(a[0])?.fame ?? 0)).slice(0, 8)
  })
  let tries: [string[], number][] = [[[], 0]]
  for (const list of choices) tries = tries.flatMap(([done, d]) => list.map(([w, more]): [string[], number] => [[...done, w], d + more])).sort((a, b) => a[1] - b[1]).slice(0, 40)
  // The closest guess wins, unless one a letter further off finds far better known films.
  let best: { q: string; cost: number } | null = null
  // The films of each word are looked up once, as a search would find them: by how a word begins. Scoring every film for every guess took a second.
  const films = new Map<string, Set<Card>>()
  const filmsOf = (word: string): Set<Card> => {
    let of = films.get(word)
    if (!of) { of = new Set(); for (const [w, known] of words) if (w.startsWith(word)) for (const f of known.films) of.add(f); films.set(word, of) }
    return of
  }
  for (const [guess, off] of tries) {
    const q = guess.join(' ')
    if (q === wanted) continue
    const [first, ...others] = guess.map(filmsOf).sort((a, b) => a.size - b.size)
    let found = 0
    // Words that stand together, as in a name or a title, say more than the same words scattered over several people of a film.
    for (const f of first!) if (others.every((o) => o.has(f))) { const w = wordsOf(f); found += (1 + f.fame) * (w.title.includes(q) || w.people.includes(q) ? 1 : 0.1) }
    const cost = off - Math.log10(found)
    if (found > 0 && (!best || cost < best.cost)) best = { q, cost }
  }
  return best?.q ?? null
}
