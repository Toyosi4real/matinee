import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apply, EMPTY, isEmpty, readOp, type Op } from '../lib/library.ts'

const all: Op[] = [
  { do: 'like', film: 'Q1', on: true }, { do: 'dislike', film: 'Q2', on: true }, { do: 'later', film: 'Q3', on: true }, { do: 'progress', film: 'Q4', at: 100, seconds: 50, length: 3000 },
  { do: 'newList', list: 'a', name: ' Horror ', film: 'Q5' }, { do: 'inList', list: 'a', film: 'Q6', on: true }, { do: 'renameList', list: 'a', name: 'Fright night' }, { do: 'merge', library: { ...EMPTY, liked: ['Q7'] } }, { do: 'name', name: 'Ann' },
]
test('changes say how things should be, so sending them twice changes nothing more', () => {
  const once = all.reduce(apply, EMPTY)
  assert.deepEqual(once, { liked: ['Q1', 'Q7'], disliked: ['Q2'], later: ['Q3'], name: 'Ann', history: [{ id: 'Q4', at: 100, seconds: 50, length: 3000 }], lists: [{ id: 'a', name: 'Fright night', films: ['Q6', 'Q5'] }] })
  for (const op of all.filter((o) => o.do !== 'newList')) assert.deepEqual(apply(once, op), once, op.do)
  assert.deepEqual(apply(once, all[4]!), once, 'a list is not made twice'); assert.ok(isEmpty(EMPTY) && !isEmpty(once))
  assert.deepEqual(apply(once, { do: 'like', film: 'Q2', on: true }).disliked, [])
})
test('a device that is behind does not undo what was watched later on another', () => {
  const s = apply(EMPTY, { do: 'progress', film: 'Q1', at: 200, seconds: 900, length: 3000 })
  assert.deepEqual(apply(s, { do: 'progress', film: 'Q1', at: 150, seconds: 10, length: 3000 }), s)
  assert.equal(apply(s, { do: 'forgetAll', at: 199 }).history.length, 1); assert.equal(apply(s, { do: 'forgetAll', at: 200 }).history.length, 0)
})
test('every change survives the network, and nothing else is taken for one', () => {
  for (const op of all) assert.deepEqual(readOp(JSON.parse(JSON.stringify(op))), op)
  for (const bad of [null, 'like', {}, { do: 'constructor' }, { do: 'like', film: 'x'.repeat(65), on: true }, { do: 'later', film: 7, on: true }, { do: 'progress', film: 'Q1', at: -1, seconds: 1, length: 1 }, { do: 'newList', list: 'a', name: 'x'.repeat(201) }]) assert.equal(readOp(bad), null, JSON.stringify(bad))
})
