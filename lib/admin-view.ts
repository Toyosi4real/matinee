import fs from 'node:fs'
import path from 'node:path'
import { hasKey } from '../tmdb/api/config.ts'
import { allFilms, anyFilmById, catalogue, tree } from './catalogue.ts'
import { hrefOf, isBuiltIn, LIMITS, rowsOf, type Curation } from './curation.ts'
import { adminDir, curationProblem } from './curation-store.ts'
import type { Film } from './film.ts'
import { health, issuesOf, type Health, type IssueId } from './health.ts'
import { shelves } from './home.ts'

/** What the admin panel is sent. Films travel as a few facts each, enough to draw and name them. */
export interface Lite { id: string; title: string; year: number; minutes: number; seconds: number; genres: string[]; directors: string[] }
export interface Listed extends Lite { issues: IssueId[]; hidden: string | null; featured: boolean }
export interface RowView { id: string; title: string; line: string; on: boolean; builtIn: boolean; href: string | null; films: Lite[] | null; shown: number }
export interface CurationView {
  hero: Curation['hero']; newFilms: boolean; pins: Lite[]; hidden: (Lite & { reason: string; at: number })[]; rows: RowView[]; custom: boolean
  limits: typeof LIMITS; visible: number; total: number; problem: string
}

export const lite = (f: Film): Lite => ({ id: f.id, title: f.title, year: f.year, minutes: f.minutes, seconds: f.video.seconds, genres: f.genres, directors: f.directors.slice(0, 2) })
const known = (ids: string[]): Lite[] => ids.map((id) => anyFilmById.get(id)).filter((f) => f !== undefined).map(lite)

export function curationView(): CurationView {
  const { curation: c, cards, films } = catalogue()
  const onPage = new Map(shelves(cards, c, []).rows.map((r) => [r.id, r.films.length]))
  return {
    hero: c.hero, newFilms: hasKey, pins: known(c.pins), custom: c.rows !== null, limits: LIMITS, visible: films.length, total: allFilms.length, problem: curationProblem(),
    hidden: c.hidden.flatMap((h) => { const f = anyFilmById.get(h.id); return f ? [{ ...lite(f), reason: h.reason, at: h.at }] : [] }),
    rows: rowsOf(c).map((r) => ({ id: r.id, title: r.title, line: r.line, on: r.on, builtIn: isBuiltIn(r.id) && r.films === null, href: hrefOf(r.id) ?? null, films: r.films && known(r.films), shown: onPage.get(r.id) ?? 0 })),
  }
}

export function listed(f: Film): Listed {
  const c = catalogue().curation
  return { ...lite(f), issues: issuesOf(f), hidden: c.hidden.find((h) => h.id === f.id)?.reason ?? null, featured: c.pins.includes(f.id) }
}

const genreName = (id: string): string => tree.genres.find((g) => g.id === id)?.name ?? id
/** The make-up of the catalogue visitors see, and the gaps in the whole of it. */
export const healthView = (): Health & { hidden: number } => ({ ...health(allFilms, genreName), hidden: allFilms.length - catalogue().films.length })

export interface FileFact { name: string; what: string; bytes: number | null; files?: number; changed: number | null }
function fact(name: string, what: string, target: string): FileFact {
  try {
    const s = fs.statSync(target)
    if (!s.isDirectory()) return { name, what, bytes: s.size, changed: s.mtimeMs }
    let bytes = 0, files = 0, changed = 0
    for (const e of fs.readdirSync(target, { withFileTypes: true })) { if (!e.isFile()) continue; const one = fs.statSync(path.join(target, e.name)); bytes += one.size; files++; changed = Math.max(changed, one.mtimeMs) }
    return { name, what, bytes, files, changed: changed || s.mtimeMs }
  } catch { return { name, what, bytes: null, changed: null } }
}

export interface Status {
  tmdb: boolean; version: string; build: string | null; built: number | null; commit: string | null; node: string; mode: string; started: number
  files: FileFact[]; problem: string
}
const text = (...parts: string[]): string | null => { try { return fs.readFileSync(path.join(/* turbopackIgnore: true */ process.cwd(), ...parts), 'utf8').trim() } catch { return null } }
/** The commit the running copy was started from, when it runs from a git checkout. */
function commit(): string | null {
  const head = text('.git', 'HEAD')
  const sha = head?.startsWith('ref: ') ? text('.git', ...head.slice(5).split('/')) ?? text('.git', 'packed-refs')?.split('\n').find((l) => l.endsWith(` ${head.slice(5)}`))?.split(' ')[0] : head
  return sha && /^[0-9a-f]{40}$/.test(sha) ? sha.slice(0, 7) : null
}

/** How the site is running. It says whether a TMDB key is set, and never the key itself. */
export function status(): Status {
  const root = process.cwd()
  let version = ''
  try { version = String((JSON.parse(text('package.json') ?? '{}') as { version?: unknown }).version ?? '') } catch { /* no version to show */ }
  const built = fact('', '', path.join(root, '.next', 'BUILD_ID')).changed
  return {
    tmdb: hasKey, version, build: process.env.NODE_ENV === 'production' ? text('.next', 'BUILD_ID') : null, built: process.env.NODE_ENV === 'production' ? built : null, commit: commit(),
    node: process.version, mode: process.env.NODE_ENV ?? 'development', started: Date.now() - Math.round(process.uptime() * 1000), problem: curationProblem(),
    files: [
      fact('data/films.json', 'The catalogue: every free film', path.join(root, 'data', 'films.json')),
      fact('data/tree.json', 'Genres, kinds of film and moods', path.join(root, 'data', 'tree.json')),
      fact('data/scenes.json', 'Subtitle lines for scene search', path.join(root, 'data', 'scenes.json')),
      fact('data/stills', 'Pictures that came with the site', path.join(root, 'data', 'stills')),
      fact('.stills', 'Pictures fetched since', path.join(root, '.stills')),
      fact('.echoes.json', 'Remembered reactions', path.join(root, '.echoes.json')),
      fact('curation.json', 'Hidden and featured films, home rows', path.join(adminDir(), 'curation.json')),
      fact('activity.json', 'The activity log', path.join(adminDir(), 'activity.json')),
    ],
  }
}
