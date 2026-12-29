import { decade, type Film } from './film.ts'

/** What can be wrong with a film's entry in the catalogue. Each is something a visitor would notice. */
export const ISSUES = [
  { id: 'poster', name: 'No poster', test: (f: Film) => !f.art },
  { id: 'summary', name: 'No summary, or one line', test: (f: Film) => f.summary.trim().length < 80 },
  { id: 'runtime', name: 'Running time missing or wrong', test: (f: Film) => !(f.minutes > 0) || Math.abs(f.minutes * 60 - f.video.seconds) > Math.max(180, f.video.seconds * 0.25) },
  { id: 'genre', name: 'No genre', test: (f: Film) => f.genres.length === 0 },
  { id: 'director', name: 'No director', test: (f: Film) => f.directors.length === 0 },
  { id: 'language', name: 'Sound film, no language', test: (f: Film) => !f.silent && f.languages.length === 0 },
  { id: 'country', name: 'No country', test: (f: Film) => f.countries.length === 0 },
  { id: 'picture', name: 'Low picture quality', test: (f: Film) => f.video.height < 360 },
] as const
export type IssueId = (typeof ISSUES)[number]['id']
export const isIssue = (v: unknown): v is IssueId => ISSUES.some((i) => i.id === v)
export const issuesOf = (f: Film): IssueId[] => ISSUES.filter((i) => i.test(f)).map((i) => i.id)

export type Count = [label: string, films: number]
export interface Health { total: number; healthy: number; decades: Count[]; genres: Count[]; languages: Count[]; issues: { id: IssueId; name: string; films: number }[] }

/** How the catalogue is made up, and how many films have each kind of gap. `genre` turns a stored genre into its name. */
export function health(films: Film[], genre: (id: string) => string = (id) => id): Health {
  const tally = (): Map<string, number> => new Map()
  const [decades, genres, languages, issues] = [tally(), tally(), tally(), tally()]
  const add = (m: Map<string, number>, k: string): void => { m.set(k, (m.get(k) ?? 0) + 1) }
  let healthy = 0
  for (const f of films) {
    add(decades, String(decade(f.year)))
    if (f.genres.length === 0) add(genres, 'No genre'); else for (const g of f.genres) add(genres, genre(g))
    if (f.silent) add(languages, 'Silent'); else if (f.languages.length === 0) add(languages, 'Not known'); else for (const l of f.languages) add(languages, l)
    const mine = issuesOf(f)
    if (mine.length === 0) healthy++
    for (const i of mine) add(issues, i)
  }
  const most = (m: Map<string, number>): Count[] => [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  return {
    total: films.length, healthy, decades: [...decades].sort((a, b) => Number(a[0]) - Number(b[0])).map(([d, n]) => [`${d}s`, n]), genres: most(genres), languages: most(languages),
    issues: ISSUES.map((i) => ({ id: i.id, name: i.name, films: issues.get(i.id) ?? 0 })),
  }
}
