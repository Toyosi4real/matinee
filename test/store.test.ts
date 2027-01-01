import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { apply, EMPTY, parse, type Op, type Saved } from '../lib/library.ts'

// A browser's storage and a server, as far as the store can tell.
const kept = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) } })
const ann = { id: 'ann', name: 'Ann', email: 'ann@example.test' }
const ben = { id: 'ben', name: 'Ben', email: 'ben@example.test' }
let here: typeof ann | null = null
let down = false
let libraries: Record<string, Saved> = {}
globalThis.fetch = (async (place: string, o?: { body?: string }) => {
  if (place === '/api/account') return Response.json(here ? { account: here, library: libraries[here.id] ?? EMPTY } : { account: null })
  if (down) throw new TypeError('no connection')
  const { account, ops } = JSON.parse(o!.body!) as { account: string; ops: Op[] }
  if (!here) return Response.json({}, { status: 401 })
  if (account !== here.id) return Response.json({}, { status: 409 })
  libraries[here.id] = ops.reduce(apply, libraries[here.id] ?? EMPTY)
  return Response.json({ ok: true })
}) as unknown as typeof fetch
const { act, ask, load, sourcesKey } = await import('../lib/store.ts')
const soon = (): Promise<void> => new Promise((r) => setTimeout(r, 20))
beforeEach(async () => { here = null; down = false; libraries = {}; kept.clear(); await ask(); act.restore(EMPTY); kept.clear() })

test('signing in moves what the browser held into the account, and out of the browser only once it has arrived', async () => {
  act.like('Q1'); act.progress('Q2', 100, 3000); act.newList('Horror', 'Q1')
  libraries.ann = { ...EMPTY, liked: ['Q9'] }
  here = ann; down = true
  await ask()
  assert.deepEqual(load().liked, ['Q9', 'Q1'], 'it is shown at once'); assert.deepEqual(parse(kept.get('matinee')!).liked, ['Q1'], 'and still in the browser, because the server has not got it')
  down = false
  await ask()
  assert.deepEqual(libraries.ann.liked, ['Q9', 'Q1']); assert.equal(libraries.ann.history[0]!.seconds, 100); assert.equal(libraries.ann.lists[0]!.name, 'Horror')
  assert.equal(kept.has('matinee'), false)
})

test('signed in, changes go to the account and nothing stays in the browser; signed out, they go to the browser', async () => {
  here = ann; await ask()
  act.like('Q1'); act.later('Q2'); await soon()
  assert.deepEqual([libraries.ann!.liked, libraries.ann!.later, kept.size], [['Q1'], ['Q2'], 0])
  here = null; await ask()
  assert.deepEqual(load().liked, [], 'nothing of the account is left to see')
  act.like('Q3'); assert.deepEqual(parse(kept.get('matinee')!).liked, ['Q3']); assert.deepEqual(libraries.ann!.liked, ['Q1'])
})

test('a tab that missed that another account signed in writes nothing into it', async () => {
  here = ann; await ask(); act.like('Q1'); await soon()
  here = ben
  act.like('Q2'); await soon()
  assert.ok(!('ben' in libraries)); assert.deepEqual(load().liked, [], 'and shows the library of whoever is here now')
  act.like('Q5'); await soon(); assert.deepEqual(libraries.ben!.liked, ['Q5']); assert.deepEqual(libraries.ann!.liked, ['Q1'])
})

test('each account on a browser has its own list of sources, and the first to sign in is given the one that was there', async () => {
  const one = JSON.stringify([{ name: 'Shelf', url: 'https://example.com/?q={title}' }])
  kept.set('matinee-sources', one)
  here = ann; await ask(); assert.equal(kept.get(sourcesKey()), one); assert.equal(kept.has('matinee-sources'), false)
  here = ben; await ask(); assert.equal(kept.get(sourcesKey()), undefined)
  here = ann; await ask(); assert.equal(kept.get(sourcesKey()), one)
})
