'use client'
import { useEffect, useState } from 'react'
import type { Card, Tree } from './film.ts'

export interface Catalogue { films: Card[]; tree: Tree; byId: Map<string, Card> }
let loading: Promise<Catalogue> | null = null
/** The same, once it has arrived. A page that is come back to can then draw itself at once, and the browser finds the place it was scrolled to. */
let here: Catalogue | null = null

/** The whole catalogue as small cards, fetched once and shared by every page. */
export const loadCatalogue = (): Promise<Catalogue> => (loading ??= fetch('/api/films')
  .then(async (r) => { if (!r.ok) throw new Error('The catalogue could not be loaded'); const d = (await r.json()) as { films: Card[]; tree: Tree }; return (here = { ...d, byId: new Map(d.films.map((f) => [f.id, f])) }) })
  .catch((e: unknown) => { loading = null; throw e }))

/** `wanted` is for a page that may not need the catalogue at all: nothing is fetched while it is false. */
export function useCatalogue(wanted = true): { data: Catalogue | null; failed: boolean; retry: () => void } {
  const [data, setData] = useState<Catalogue | null>(() => (wanted ? here : null))
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!wanted) return
    let live = true
    setFailed(false)
    loadCatalogue().then((d) => live && setData(d), () => live && setFailed(true))
    return () => { live = false }
  }, [attempt, wanted])
  return { data, failed, retry: () => setAttempt((n) => n + 1) }
}
