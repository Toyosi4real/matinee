import assert from 'node:assert/strict'
import { test } from 'node:test'
import { image, titles, type Raw } from '../lib/titles.ts'

test('a list of new titles leaves out people and adult films, and fills in what is missing', () => {
  const list: Raw[] = [
    { id: 1, media_type: 'movie', title: 'A Film', release_date: '2026-11-02', vote_average: 7.5, vote_count: 90, overview: 'Something happens.', poster_path: '/a.jpg' },
    { id: 2, media_type: 'tv', name: 'A Series', first_air_date: '' },
    { id: 3, media_type: 'person', name: 'Somebody' },
    { id: 4, media_type: 'movie', title: 'Not here', adult: true },
  ]
  assert.deepEqual(titles(list), [
    { id: 1, type: 'movie', name: 'A Film', year: '2026', poster: '/a.jpg', backdrop: null, rating: 7.5, votes: 90, overview: 'Something happens.' },
    { id: 2, type: 'tv', name: 'A Series', year: '', poster: null, backdrop: null, rating: 0, votes: 0, overview: '' },
  ])
  // Lists of one kind do not say of each title what it is.
  assert.deepEqual(titles([{ id: 5, name: 'Shown' }, { id: 6, adult: true }], 'tv').map((t) => [t.id, t.type]), [[5, 'tv']])
  assert.deepEqual(titles(undefined), [])
  assert.equal(image('/a.jpg', 'w342'), 'https://image.tmdb.org/t/p/w342/a.jpg')
})
