import { answer, refuse } from '@/lib/admin-auth'
import { listed } from '@/lib/admin-view'
import { score } from '@/lib/browse'
import { allFilms, anyCardById } from '@/lib/catalogue'
import { ISSUES, isIssue } from '@/lib/health'

const PAGE = 24

/** Films from the whole catalogue, hidden ones included: by search, by what is missing, or both. */
export function GET(request: Request): Response {
  const no = refuse(request)
  if (no) return no
  const p = new URL(request.url).searchParams
  const q = (p.get('q') ?? '').trim().slice(0, 120)
  const issue = p.get('issue')
  const test = isIssue(issue) ? ISSUES.find((i) => i.id === issue)!.test : null
  const from = Math.min(100_000, Math.max(0, Math.trunc(Number(p.get('from'))) || 0))
  let found = test ? allFilms.filter(test) : allFilms
  // A film's number finds it at once; anything else is searched like the public search box does.
  if (/^Q\d{1,12}$/i.test(q)) found = found.filter((f) => f.id === q.toUpperCase())
  else if (q) found = found.map((f) => ({ f, s: score(anyCardById.get(f.id)!, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.f)
  return answer({ total: found.length, from, films: found.slice(from, from + PAGE).map(listed), more: from + PAGE < found.length })
}
