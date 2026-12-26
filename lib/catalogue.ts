import fs from 'node:fs'
import path from 'node:path'
import { toCard, type Card, type Film, type Tree } from './film.ts'

const read = <T>(name: string): T => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', name), 'utf8')) as T
export const films: Film[] = read('films.json')
export const tree: Tree = read('tree.json')
export const cards: Card[] = films.map(toCard)
export const filmById = new Map(films.map((f) => [f.id, f]))
export const cardById = new Map(cards.map((c) => [c.id, c]))
/** Free films by their TMDB number, so a page about a film can offer the whole film when we have it. */
export const freeByTmdb = new Map(films.filter((f) => f.tmdb).map((f) => [f.tmdb!, f.id]))
