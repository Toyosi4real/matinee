import assert from 'node:assert/strict'
import { test } from 'node:test'
import { eras } from '../lib/new-query.ts'

test('the years on offer move with the calendar', () => {
  assert.deepEqual(eras(2026).slice(0, 2), [['This year', '2026', '2026'], ['Last 5 years', '2022', '2026']])
  assert.deepEqual(eras(2027).slice(0, 2), [['This year', '2027', '2027'], ['Last 5 years', '2023', '2027']])
  assert.ok(eras(2027).every(([, from, to]) => /^\d{4}$/.test(from) && from <= to))
})
