import fs from 'node:fs'
import path from 'node:path'
import { visible, type Curation } from './curation.ts'
import { curation } from './curation-store.ts'
import { toCard, type Card, type Film, type Tree } from './film.ts'

const read = <T>(name: string): T => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', name), 'utf8')) as T
/** Every film in the data, including the ones the owner has hidden. Public pages use `catalogue()` instead. */
export const allFilms: Film[] = read('films.json')
export const tree: Tree = read('tree.json')
const allCards: Card[] = allFilms.map(toCard)
export const anyFilmById = new Map(allFilms.map((f) => [f.id, f]))
export const anyCardById = new Map(allCards.map((c) => [c.id, c]))

export interface Catalogue {
  curation: Curation
  films: Film[]; cards: Card[]
  filmById: Map<string, Film>; cardById: Map<string, Card>
  /** Free films by their TMDB number, so a page about a film can offer the whole film when we have it. */
  freeByTmdb: Map<number, string>
}
let made: Catalogue | undefined

/** The catalogue as visitors see it now: everything except what the owner has hidden. Worked out again only when the owner changes something. */
export function catalogue(): Catalogue {
  const c = curation()
  if (made?.curation === c) return made
  const films = visible(allFilms, c)
  const cards = visible(allCards, c)
  return (made = {
    curation: c, films, cards, filmById: new Map(films.map((f) => [f.id, f])), cardById: new Map(cards.map((f) => [f.id, f])),
    freeByTmdb: new Map(films.filter((f) => f.tmdb).map((f) => [f.tmdb!, f.id])),
  })
}
