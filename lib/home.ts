import { hrefOf, rowsOf, SHELVES, type Curation } from './curation.ts'
import type { Card, Film } from './film.ts'

/** Good enough to open the page with: a real film, a clear picture, and something to say about it. */
const worthy = (f: Film): boolean => f.minutes >= 40 && f.video.height >= 360 && f.summary.length > 140 && !f.note && f.genres.length > 0

/**
 * The films that lead the home page. The ones the owner has featured come first, in their order;
 * the rest of the places go to celebrated films, a different set each day.
 */
export function leading(films: Film[], pins: string[], day: number, count = 5): Film[] {
  const byId = new Map(films.map((f) => [f.id, f]))
  const pinned = pins.map((id) => byId.get(id)).filter((f) => f !== undefined).slice(0, count)
  const pool = films.filter(worthy).slice(0, 30).filter((f) => !pins.includes(f.id))
  const rest = Array.from({ length: Math.min(count - pinned.length, pool.length) }, (_, i) => pool[(day * 5 + i) % pool.length]!)
  return [...pinned, ...rest]
}

export interface HomeRow { id: string; title: string; line: string; href?: string; films: Card[] }

/**
 * The shelves of the home page: the celebrated films first, then every row that is switched on, in the owner's order.
 * A film appears once on the page where that leaves a row full enough, and `used` says which films have been shown.
 */
export function shelves(cards: Card[], c: Curation, lead: string[]): { celebrated: Card[]; rows: HomeRow[]; used: Set<string> } {
  const byId = new Map(cards.map((f) => [f.id, f]))
  const used = new Set(lead)
  const take = (test: (f: Card) => boolean, count = 16): Card[] => {
    const all = cards.filter(test)
    const fresh = all.filter((f) => !used.has(f.id)).slice(0, count)
    const list = fresh.length >= 6 ? fresh : all.slice(0, count)
    list.forEach((f) => used.add(f.id))
    return list
  }
  const pinned = c.pins.map((id) => byId.get(id)).filter((f) => f !== undefined)
  pinned.forEach((f) => used.add(f.id))
  const celebrated = [...pinned, ...take(() => true, Math.max(0, 18 - pinned.length))]
  const rows: HomeRow[] = []
  for (const r of rowsOf(c)) {
    if (!r.on) continue
    const rule = SHELVES.find((s) => s.id === r.id)
    // A hand-picked collection shows exactly what was picked, even films that are on the page already.
    const films = r.films ? r.films.map((id) => byId.get(id)).filter((f) => f !== undefined) : rule ? take(rule.test) : []
    if (films.length >= (r.films ? 1 : 4)) rows.push({ id: r.id, title: r.title, line: r.line, href: r.films ? undefined : hrefOf(r.id), films })
  }
  return { celebrated, rows, used }
}
