import assert from 'node:assert/strict'
import { test } from 'node:test'
import { eras, latest, sortOf } from '../lib/new-query.ts'

test('the years on offer move with the calendar', () => {
  assert.deepEqual(eras(2026).slice(0, 2), [['This year', '2026', '2026'], ['Last 5 years', '2022', '2026']])
  assert.deepEqual(eras(2027).slice(0, 2), [['This year', '2027', '2027'], ['Last 5 years', '2023', '2027']])
  assert.ok(eras(2027).every(([, from, to]) => /^\d{4}$/.test(from) && from <= to))
})

test('"Newest first" never opens with films that are not out yet, and other orders keep the whole year', () => {
  assert.equal(latest('2026', 'newest', '2026-06-15'), '2026-06-15'); assert.equal(latest(undefined, 'newest', '2026-06-15'), '2026-06-15')
  assert.equal(latest('2019', 'newest', '2026-06-15'), '2019-12-31')
  assert.equal(latest('2026', 'popular', '2026-06-15'), '2026-12-31'); assert.equal(latest(undefined, 'popular', '2026-06-15'), undefined)
})

test('only a sort order that is on offer is taken from an address', () => {
  assert.equal(sortOf('rated'), 'rated')
  for (const bad of [undefined, '', 'constructor', 'toString', ['rated'], 'RATED']) assert.equal(sortOf(bad), 'popular', String(bad))
})
