'use client'
import { useMemo } from 'react'
import { useCatalogue } from '@/lib/cards'
import { namer, reason } from '@/lib/names'
import { recommend } from '@/lib/recommend'
import { unfinished, useSaved } from '@/lib/store'
import { FilmCard } from './card'
import { Row } from './row'

/** Rows that depend on what this person has watched and liked. They appear only once there is something to show. */
export function Personal() {
  const saved = useSaved()
  const unseen = unfinished(saved)
  const any = unseen.length > 0 || saved.liked.length > 0 || saved.history.length > 0 || saved.later.length > 0
  // The home page itself is complete without the catalogue, so a first visit does not download it.
  const { data } = useCatalogue(any)
  const picks = useMemo(() => (data ? recommend(data.films, { liked: saved.liked, disliked: saved.disliked, watched: saved.history.map((h) => h.id) }, reason(data.tree), 14) : []), [data, saved.liked, saved.disliked, saved.history])
  if (!any || !data) return null
  const name = namer(data.tree)
  // A film that is no longer shown leaves its place to the next one, and a shelf with nothing left on it is not put up.
  const started = unseen.filter((h) => data.byId.has(h.id))
  const later = saved.later.filter((id) => data.byId.has(id))
  return (
    <>
      {started.length > 0 && (
        <Row title="Continue watching" line="Pick up where you stopped">
          {started.slice(0, 12).map((h) => { const f = data.byId.get(h.id); return f && <FilmCard key={f.id} film={f} wide progress={h.seconds / h.length} genre={`${Math.max(1, Math.round((h.length - h.seconds) / 60))} min left`} /> })}
        </Row>
      )}
      {picks.length > 0 && (
        <Row title="Picked for you" line="Each one says why it is here" href="/library">
          {picks.map((p) => <FilmCard key={p.film.id} film={p.film} genre={p.film.genres[0] && name('genre', p.film.genres[0])} why={`You ${saved.liked.includes(p.because.film.id) ? 'liked' : 'watched'} ${p.because.film.title}: ${p.because.share}`} />)}
        </Row>
      )}
      {later.length > 0 && (
        <Row title="Your watch later list" href="/library?tab=later">
          {later.slice(0, 14).map((id) => { const f = data.byId.get(id); return f && <FilmCard key={id} film={f} genre={f.genres[0] && name('genre', f.genres[0])} /> })}
        </Row>
      )}
    </>
  )
}
