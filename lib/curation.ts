import type { Card } from './film.ts'

/**
 * What the owner of the site has decided: which films lead the home page, which are hidden, and how the home rows read.
 * This file is only data and rules. Reading and writing the file on disk is in curation-store.ts.
 */
export interface Hidden { id: string; reason: string; at: number }
/** One row of the home page. `films` is a hand-picked list; null means the row fills itself by its built-in rule. */
export interface RowEdit { id: string; title: string; line: string; on: boolean; films: string[] | null }
export interface Curation { hero: 'new' | 'free'; pins: string[]; hidden: Hidden[]; rows: RowEdit[] | null }

export const LIMITS = { pins: 12, hidden: 3000, rows: 30, films: 40, title: 60, line: 120, reason: 200 } as const
export const empty = (): Curation => ({ hero: 'new', pins: [], hidden: [], rows: null })

const FILM = /^Q[0-9]{1,12}$/
const ROW = /^[a-z0-9-]{1,40}$/
export const isFilmId = (v: unknown): v is string => typeof v === 'string' && FILM.test(v)
/** One line of visible text, no longer than `most`. */
export const tidy = (v: unknown, most: number): string => (typeof v === 'string' ? v.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, most).trim() : '')
const ids = (v: unknown, most: number): string[] => [...new Set(Array.isArray(v) ? v.filter(isFilmId) : [])].slice(0, most)

/** The shelves the home page has always had. Each fills itself from the catalogue. */
export interface Shelf { id: string; title: string; line: string; href: string; test: (f: Card) => boolean }
export const SHELVES: Shelf[] = [
  { id: 'noir', title: 'Shadows and bad choices', line: 'Film noir, in full', href: '/browse?branch=film-noir', test: (f) => f.branches.includes('film-noir') },
  { id: 'horror', title: 'Lights off', line: 'Vampires, monsters and old dark houses', href: '/browse?genre=horror', test: (f) => f.genres.includes('horror') },
  { id: 'slapstick', title: 'Pure slapstick', line: 'Chaplin, Keaton, Lloyd and friends', href: '/browse?branch=slapstick', test: (f) => f.branches.includes('slapstick') },
  { id: 'science-fiction', title: 'Rockets, robots and rays', line: 'Science fiction before computers drew it', href: '/browse?genre=science-fiction', test: (f) => f.genres.includes('science-fiction') },
  { id: 'short', title: 'Ten minutes or less', line: 'Whole films, shorter than a coffee break', href: '/browse?length=moment&length=short&sort=popular', test: (f) => f.minutes <= 10 },
  { id: 'animation', title: 'Drawn by hand', line: 'Cartoons and animation pioneers', href: '/browse?genre=animation', test: (f) => f.genres.includes('animation') },
  { id: 'western', title: 'Out west', line: 'Outlaws, sheriffs and open country', href: '/browse?genre=western', test: (f) => f.genres.includes('western') },
  { id: 'crime', title: 'Crime does not pay', line: 'Gangsters, heists and detectives', href: '/browse?genre=crime', test: (f) => f.genres.includes('crime') && !f.branches.includes('film-noir') },
  { id: 'documentary', title: 'The real world', line: 'Documentaries and the very first films', href: '/browse?genre=documentary', test: (f) => f.genres.includes('documentary') },
  { id: 'soviet', title: 'Soviet cinema', line: 'Montage, comedy and fairy tales', href: '/browse?country=Soviet+Union', test: (f) => f.countries.includes('Soviet Union') },
]
const shelf = (id: string): Shelf | undefined => SHELVES.find((s) => s.id === id)
const asRow = (s: Shelf): RowEdit => ({ id: s.id, title: s.title, line: s.line, on: true, films: null })

/**
 * Reads whatever is in the file. It may have been edited by hand or written by an older version, so nothing is trusted:
 * anything that is not what it should be is dropped, and what is left is always a complete, usable answer.
 */
export function parseCuration(value: unknown): Curation {
  const v = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, unknown>
  const list = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter((i) => i && typeof i === 'object' && !Array.isArray(i)) : [])
  const seen = new Set<string>()
  const hidden = list(v.hidden).filter((h) => isFilmId(h.id) && !seen.has(h.id) && seen.add(h.id)).slice(0, LIMITS.hidden)
    .map((h) => ({ id: h.id as string, reason: tidy(h.reason, LIMITS.reason), at: Number.isFinite(h.at) ? Math.max(0, Math.trunc(h.at as number)) : 0 }))
  const rowIds = new Set<string>()
  const rows = Array.isArray(v.rows)
    ? list(v.rows).filter((r) => typeof r.id === 'string' && ROW.test(r.id) && !rowIds.has(r.id) && rowIds.add(r.id))
      // A row with no films of its own has to be one of the built-in shelves, or there is nothing to fill it with.
      .filter((r) => Array.isArray(r.films) || shelf(r.id as string)).slice(0, LIMITS.rows)
      .map((r) => ({ id: r.id as string, title: tidy(r.title, LIMITS.title) || shelf(r.id as string)?.title || 'Collection', line: tidy(r.line, LIMITS.line), on: r.on !== false, films: Array.isArray(r.films) ? ids(r.films, LIMITS.films) : null }))
    : null
  return { hero: v.hero === 'free' ? 'free' : 'new', pins: ids(v.pins, LIMITS.pins).filter((id) => !seen.has(id)), hidden, rows }
}

/** The rows of the home page in order, switched-off ones included. Built-in shelves the file does not mention keep their place at the end. */
export function rowsOf(c: Curation): RowEdit[] {
  if (!c.rows) return SHELVES.map(asRow)
  const known = new Set(c.rows.map((r) => r.id))
  return [...c.rows, ...SHELVES.filter((s) => !known.has(s.id)).map(asRow)]
}
export const isBuiltIn = (id: string): boolean => shelf(id) !== undefined
export const hrefOf = (id: string): string | undefined => shelf(id)?.href

/** The catalogue without the films the owner has hidden. Every public page reads the catalogue through this. */
export function visible<T extends { id: string }>(films: T[], c: Curation): T[] {
  if (c.hidden.length === 0) return films
  const gone = new Set(c.hidden.map((h) => h.id))
  return films.filter((f) => !gone.has(f.id))
}

/** Everything the owner can change. */
export type Change =
  | { do: 'hide'; id: string; reason: string } | { do: 'restore'; id: string }
  | { do: 'pin'; id: string } | { do: 'unpin'; id: string } | { do: 'pins'; ids: string[] }
  | { do: 'hero'; value: 'new' | 'free' }
  | { do: 'row'; id: string; title?: string; line?: string; on?: boolean; films?: string[] }
  | { do: 'rows'; order: string[] }
  | { do: 'collection'; title: string; line: string; films: string[] }
  | { do: 'drop'; id: string } | { do: 'reset-rows' }

export type Changed = { ok: true; next: Curation; what: string } | { ok: false; error: string }
const no = (error: string): Changed => ({ ok: false, error })

/**
 * Applies one change and says in words what happened, for the activity log. `title` knows every film in the whole catalogue,
 * hidden ones included, and answers undefined for a film that does not exist. Nothing is changed when the answer is an error.
 */
export function change(c: Curation, input: unknown, title: (id: string) => string | undefined, now = Date.now()): Changed {
  const a = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const name = (id: string): string => title(id) ?? id
  const film = (id: unknown): id is string => isFilmId(id) && title(id) !== undefined
  const hiddenIds = new Set(c.hidden.map((h) => h.id))
  const rows = rowsOf(c)
  const picks = (list: unknown): string[] | null => (Array.isArray(list) && list.length <= LIMITS.films && list.every(film) ? [...new Set(list as string[])] : null)
  switch (a.do) {
    case 'hide': {
      const reason = tidy(a.reason, LIMITS.reason)
      if (!film(a.id)) return no('There is no such film in the catalogue.')
      if (hiddenIds.has(a.id)) return no('This film is already hidden.')
      if (reason.length < 3) return no('Say why the film is being hidden, in a few words.')
      if (c.hidden.length >= LIMITS.hidden) return no('Too many films are hidden. Restore some first.')
      const id = a.id
      return { ok: true, what: `Hid “${name(id)}”: ${reason}`, next: { ...c, hidden: [{ id, reason, at: now }, ...c.hidden], pins: c.pins.filter((p) => p !== id) } }
    }
    case 'restore': {
      if (!isFilmId(a.id) || !hiddenIds.has(a.id)) return no('This film is not hidden.')
      const id = a.id
      return { ok: true, what: `Restored “${name(id)}”`, next: { ...c, hidden: c.hidden.filter((h) => h.id !== id) } }
    }
    case 'pin': {
      if (!film(a.id)) return no('There is no such film in the catalogue.')
      if (hiddenIds.has(a.id)) return no('A hidden film cannot be featured. Restore it first.')
      if (c.pins.includes(a.id)) return no('This film is already featured.')
      if (c.pins.length >= LIMITS.pins) return no(`At most ${LIMITS.pins} films can be featured. Remove one first.`)
      return { ok: true, what: `Featured “${name(a.id)}” on the home page`, next: { ...c, pins: [...c.pins, a.id] } }
    }
    case 'unpin': {
      if (!isFilmId(a.id) || !c.pins.includes(a.id)) return no('This film is not featured.')
      const id = a.id
      return { ok: true, what: `Stopped featuring “${name(id)}”`, next: { ...c, pins: c.pins.filter((p) => p !== id) } }
    }
    case 'pins': {
      const next = Array.isArray(a.ids) ? [...new Set(a.ids as unknown[])] : []
      if (next.length !== c.pins.length || !next.every((id) => typeof id === 'string' && c.pins.includes(id))) return no('The featured films changed in the meantime. Load the page again.')
      return { ok: true, what: 'Changed the order of the featured films', next: { ...c, pins: next as string[] } }
    }
    case 'hero': {
      if (a.value !== 'new' && a.value !== 'free') return no('Choose what opens the home page.')
      if (a.value === c.hero) return no('The home page already opens this way.')
      return { ok: true, what: a.value === 'free' ? 'The home page now opens with the featured free films' : 'The home page now opens with this week’s new films', next: { ...c, hero: a.value } }
    }
    case 'row': {
      const old = rows.find((r) => r.id === a.id)
      if (!old) return no('There is no such row.')
      const next = { ...old }
      if (a.title !== undefined) { next.title = tidy(a.title, LIMITS.title); if (!next.title) return no('A row needs a title.') }
      if (a.line !== undefined) next.line = tidy(a.line, LIMITS.line)
      if (a.on !== undefined) next.on = a.on === true
      if (a.films !== undefined) {
        if (old.films === null) return no('This row fills itself. Its films cannot be chosen by hand.')
        const chosen = picks(a.films)
        if (!chosen) return no('One of these films is not in the catalogue.')
        next.films = chosen
      }
      if (JSON.stringify(next) === JSON.stringify(old)) return no('Nothing was changed.')
      const what = next.on !== old.on ? `Switched the row “${next.title}” ${next.on ? 'on' : 'off'}` : next.title !== old.title ? `Renamed the row “${old.title}” to “${next.title}”` : a.films !== undefined ? `Changed the films in “${next.title}” (${next.films!.length})` : `Changed the line under “${next.title}”`
      return { ok: true, what, next: { ...c, rows: rows.map((r) => (r.id === old.id ? next : r)) } }
    }
    case 'rows': {
      const order = Array.isArray(a.order) ? [...new Set(a.order as unknown[])] : []
      if (order.length !== rows.length || !order.every((id) => rows.some((r) => r.id === id))) return no('The rows changed in the meantime. Load the page again.')
      return { ok: true, what: 'Changed the order of the home rows', next: { ...c, rows: order.map((id) => rows.find((r) => r.id === id)!) } }
    }
    case 'collection': {
      const heading = tidy(a.title, LIMITS.title)
      const chosen = picks(a.films ?? [])
      if (!heading) return no('A collection needs a title.')
      if (!chosen) return no('One of these films is not in the catalogue.')
      if (rows.length >= LIMITS.rows) return no('The home page has as many rows as it can hold. Remove one first.')
      let id = `c-${now.toString(36)}`
      while (rows.some((r) => r.id === id)) id += 'x'
      return { ok: true, what: `Added the collection “${heading}”`, next: { ...c, rows: [{ id, title: heading, line: tidy(a.line, LIMITS.line), on: true, films: chosen }, ...rows] } }
    }
    case 'drop': {
      const old = rows.find((r) => r.id === a.id)
      if (!old) return no('There is no such row.')
      if (old.films === null) return no('A built-in row cannot be removed. Switch it off instead.')
      return { ok: true, what: `Removed the collection “${old.title}”`, next: { ...c, rows: rows.filter((r) => r !== old) } }
    }
    case 'reset-rows':
      return c.rows === null ? no('The rows are already as they were made.') : { ok: true, what: 'Put the home rows back as they were made', next: { ...c, rows: null } }
    default: return no('This is not something the panel can do.')
  }
}
