import { catalogue } from '@/lib/catalogue'
import { findScenes } from '@/lib/scenes'
import { scripts } from '@/lib/scripts'

/** Moments where something is said: across every film, or inside one. */
export function GET(request: Request): Response {
  const p = new URL(request.url).searchParams
  const q = (p.get('q') ?? '').slice(0, 120)
  const film = p.get('film')
  const { cardById } = catalogue()
  const all = scripts()
  const one = film ? all.get(film) : undefined
  if (film && !one) return Response.json({ scenes: [], searchable: false })
  const scenes = findScenes(one ? [[film!, one]] : all, q, one ? { most: 40, each: 40 } : {})
  if (one) scenes.sort((a, b) => a.seconds - b.seconds) // inside one film, in the order they happen
  return Response.json({ searchable: true, scenes: scenes.map((s) => ({ ...s, title: cardById.get(s.film)?.title, year: cardById.get(s.film)?.year })) }, { headers: { 'Cache-Control': 'public, max-age=3600' } })
}
