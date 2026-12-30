import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

// The store keeps its file wherever ADMIN_DATA says, so these tests never touch the real one.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'matinee-curation-'))
process.env.ADMIN_DATA = dir
test.after(() => fs.rmSync(dir, { recursive: true, force: true }))

const { browse, emptyQuery, score } = await import('../lib/browse.ts')
const { allFilms, anyFilmById, catalogue } = await import('../lib/catalogue.ts')
const { change, empty, LIMITS, parseCuration, rowsOf, SHELVES, visible } = await import('../lib/curation.ts')
const { curation, curationProblem, saveCuration, writeWhole } = await import('../lib/curation-store.ts')
const { leading, shelves } = await import('../lib/home.ts')
const { findScenes } = await import('../lib/scenes.ts')
const { scripts } = await import('../lib/scripts.ts')
const { emptyBrief, plan } = await import('../lib/tonight.ts')
type Curation = ReturnType<typeof empty>

const file = path.join(dir, 'curation.json')
const title = (id: string): string | undefined => anyFilmById.get(id)?.title
const must = (c: Curation, a: unknown, now = 1000): Curation => { const r = change(c, a, title, now); assert.ok(r.ok, r.ok ? '' : r.error); return r.next }
const refused = (c: Curation, a: unknown): string => { const r = change(c, a, title); assert.ok(!r.ok); return r.error }
const nosferatu = allFilms.find((f) => f.title === 'Nosferatu')!
const [first, second, third] = allFilms.map((f) => f.id) as [string, string, string]

test('a hidden film leaves the catalogue everywhere, and comes back when it is restored', () => {
  saveCuration(empty())
  const before = catalogue()
  assert.equal(before.films.length, allFilms.length)
  assert.ok(scripts().has(nosferatu.id), 'the test needs a film with subtitles')
  const said = scripts().get(nosferatu.id)!.lines[40]![1]

  saveCuration(must(curation(), { do: 'hide', id: nosferatu.id, reason: 'Wrong file' }))
  const now = catalogue()
  assert.notEqual(now, before)
  assert.equal(now.films.length, allFilms.length - 1); assert.equal(now.cards.length, allFilms.length - 1)
  assert.equal(now.filmById.get(nosferatu.id), undefined); assert.equal(now.cardById.get(nosferatu.id), undefined)
  if (nosferatu.tmdb) assert.equal(now.freeByTmdb.get(nosferatu.tmdb), undefined)
  // Browse, search, scene search and the night planner all work from this list, so none of them can show the film.
  assert.ok(browse(now.cards, emptyQuery()).films.every((f) => f.id !== nosferatu.id))
  assert.ok(now.cards.filter((f) => score(f, 'nosferatu') > 0).every((f) => f.id !== nosferatu.id))
  assert.ok(!scripts().has(nosferatu.id)); assert.ok(findScenes(scripts(), said).every((s) => s.film !== nosferatu.id))
  const horror = (seed: number) => ({ ...emptyBrief(), minutes: 240, want: { genre: ['horror'], decade: ['1920'], language: [] }, seed })
  const seed = Array.from({ length: 60 }, (_, i) => i + 1).find((n) => plan(before.cards, horror(n)).slots.some((s) => s.film.id === nosferatu.id))
  assert.ok(seed, 'the test needs a night that would have shown the film')
  const night = plan(now.cards, horror(seed))
  assert.ok(night.slots.length > 0 && night.slots.every((s) => s.film.id !== nosferatu.id))
  assert.equal(catalogue(), now, 'nothing is worked out twice while the file stays the same')

  saveCuration(must(curation(), { do: 'restore', id: nosferatu.id }))
  assert.equal(catalogue().films.length, allFilms.length); assert.ok(catalogue().filmById.has(nosferatu.id)); assert.ok(scripts().has(nosferatu.id))
})

test('the file is written whole, read again when it changes, and survives being damaged', () => {
  saveCuration(must(empty(), { do: 'pin', id: first }))
  const stored = JSON.parse(fs.readFileSync(file, 'utf8')) as Curation & { version: number }
  assert.equal(stored.version, 1); assert.deepEqual(stored.pins, [first])
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.endsWith('.tmp')), [], 'no draft is left behind')
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o077, 0, 'only the owner of the server may read it')

  // Somebody edits the file by hand: the running site notices without a restart.
  writeWhole(file, JSON.stringify({ pins: [second], hidden: [{ id: third, reason: 'By hand', at: 5 }] }))
  assert.deepEqual(curation().pins, [second]); assert.equal(catalogue().filmById.has(third), false)

  // A file that is not JSON hides nothing, says so, and is kept aside when the next change is saved.
  fs.writeFileSync(file, '{ "pins": [')
  assert.deepEqual(curation(), empty()); assert.match(curationProblem(), /could not be read/)
  assert.equal(catalogue().films.length, allFilms.length)
  saveCuration(must(curation(), { do: 'pin', id: third }))
  assert.equal(curationProblem(), ''); assert.deepEqual(curation().pins, [third])
  assert.equal(fs.readdirSync(dir).filter((n) => n.startsWith('curation.unreadable-')).length, 1)

  // A file that is there but will not open says so too, and is never written over: the decisions in it are still good.
  const whole = fs.readFileSync(file, 'utf8')
  if (process.platform !== 'win32' && process.getuid?.() !== 0) {
    fs.writeFileSync(file, `${whole}\n`); fs.chmodSync(file, 0o000)
    assert.deepEqual(curation(), empty()); assert.match(curationProblem(), /may not open it/)
    assert.throws(() => saveCuration(must(curation(), { do: 'pin', id: first })), /cannot be opened/)
    fs.chmodSync(file, 0o600)
    assert.equal(curationProblem(), ''); assert.deepEqual(curation().pins, [third])
  }

  // A write that cannot finish leaves the old file exactly as it was.
  const kept = fs.readFileSync(file, 'utf8')
  assert.throws(() => writeWhole(path.join(file, 'below-a-file.json'), 'x'))
  assert.equal(fs.readFileSync(file, 'utf8'), kept)
  fs.rmSync(file); assert.deepEqual(curation(), empty())
})

test('whatever is in the file, what comes out is safe to use', () => {
  for (const bad of [null, 5, 'x', [], { pins: 'Q1', hidden: {}, rows: 7 }, { hidden: [null, 4, { id: 'nope' }] }]) assert.deepEqual(parseCuration(bad), empty())
  // Rows that cannot be are dropped, and the built-in shelves still stand.
  assert.deepEqual(rowsOf(parseCuration({ rows: [{ id: 'UPPER' }, { id: 'no-such-shelf', title: 'x' }, 'row'] })).map((r) => r.id), SHELVES.map((s) => s.id))
  const c = parseCuration({
    hero: 'free', pins: ['Q1', 'Q1', '../etc', 7, 'Q2', 'Q9'], hidden: [{ id: 'Q9', reason: `  too\n long ${'x'.repeat(400)}`, at: 'soon' }, { id: 'Q9', reason: 'twice' }],
    rows: [{ id: 'horror', title: '  Fright\tnight ', on: false, films: null }, { id: 'c-1', title: '', films: ['Q3', 'bad', 'Q3'] }, { id: 'horror', title: 'again' }],
  })
  assert.equal(c.hero, 'free'); assert.deepEqual(c.pins, ['Q1', 'Q2'], 'a hidden film cannot stay featured')
  assert.equal(c.hidden.length, 1); assert.equal(c.hidden[0]!.at, 0); assert.equal(c.hidden[0]!.reason.length, LIMITS.reason); assert.ok(c.hidden[0]!.reason.startsWith('too long x'))
  assert.deepEqual(c.rows, [{ id: 'horror', title: 'Fright night', line: '', on: false, films: null }, { id: 'c-1', title: 'Collection', line: '', on: true, films: ['Q3'] }])
  assert.deepEqual(parseCuration(JSON.parse(JSON.stringify(c))), c)
  assert.equal(parseCuration({ pins: Array.from({ length: 50 }, (_, i) => `Q${i}`) }).pins.length, LIMITS.pins)
})

test('the rules of hiding and featuring', () => {
  assert.match(refused(empty(), { do: 'hide', id: first, reason: ' ' }), /why/)
  assert.match(refused(empty(), { do: 'hide', id: 'Q999999999999', reason: 'Not ours' }), /no such film/)
  assert.match(refused(empty(), { do: 'hide', id: { toString: () => first }, reason: 'Not a string' }), /no such film/)
  let c = must(must(empty(), { do: 'pin', id: first }), { do: 'pin', id: second })
  assert.match(refused(c, { do: 'pin', id: first }), /already/)
  assert.deepEqual(must(c, { do: 'pins', ids: [second, first] }).pins, [second, first])
  assert.match(refused(c, { do: 'pins', ids: [second, third] }), /meantime/); assert.match(refused(c, { do: 'pins', ids: [second] }), /meantime/)
  c = must(c, { do: 'hide', id: first, reason: 'Broken video' }, 77)
  assert.deepEqual(c.pins, [second]); assert.deepEqual(c.hidden, [{ id: first, reason: 'Broken video', at: 77 }])
  assert.match(refused(c, { do: 'pin', id: first }), /Restore it first/); assert.match(refused(c, { do: 'hide', id: first, reason: 'Again' }), /already hidden/)
  assert.match(refused(c, { do: 'restore', id: second }), /not hidden/)
  const told = change(c, { do: 'restore', id: first }, title)
  assert.ok(told.ok && told.what === `Restored “${title(first)}”` && told.next.hidden.length === 0)
  let full = empty()
  for (const f of allFilms.slice(10, 10 + LIMITS.pins)) full = must(full, { do: 'pin', id: f.id })
  assert.match(refused(full, { do: 'pin', id: first }), /At most/)
  assert.equal(must(empty(), { do: 'hero', value: 'free' }).hero, 'free'); assert.match(refused(empty(), { do: 'hero', value: 'loud' }), /Choose/)
  for (const bad of [null, 'hide', {}, { do: 'delete-everything' }, { do: '__proto__' }]) assert.match(refused(empty(), bad), /not something/)
})

test('home rows can be renamed, reordered, switched off, added by hand and put back', () => {
  assert.deepEqual(rowsOf(empty()).map((r) => r.id), SHELVES.map((s) => s.id))
  let c = must(empty(), { do: 'row', id: 'horror', title: 'Fright night', line: '' })
  assert.equal(rowsOf(c).find((r) => r.id === 'horror')!.title, 'Fright night'); assert.equal(rowsOf(c).length, SHELVES.length)
  c = must(c, { do: 'row', id: 'western', on: false })
  assert.match(refused(c, { do: 'row', id: 'western', on: false }), /Nothing/); assert.match(refused(c, { do: 'row', id: 'horror', title: ' ' }), /title/)
  assert.match(refused(c, { do: 'row', id: 'horror', films: [first] }), /fills itself/); assert.match(refused(c, { do: 'drop', id: 'horror' }), /Switch it off/)
  c = must(c, { do: 'collection', title: 'Staff picks', line: 'Chosen by hand', films: [third, first, third] }, 4242)
  const mine = rowsOf(c)[0]!
  assert.deepEqual({ ...mine, id: '' }, { id: '', title: 'Staff picks', line: 'Chosen by hand', on: true, films: [third, first] })
  assert.match(refused(c, { do: 'collection', title: 'Bad', line: '', films: ['Q999999999999'] }), /not in the catalogue/)
  c = must(c, { do: 'row', id: mine.id, films: [second] })
  const order = [...rowsOf(c).map((r) => r.id)].reverse()
  c = must(c, { do: 'rows', order })
  assert.deepEqual(rowsOf(c).map((r) => r.id), order); assert.match(refused(c, { do: 'rows', order: order.slice(1) }), /meantime/)
  // What the home page shows: the owner's order, without the row that is off, and the collection exactly as picked.
  const cards = catalogue().cards
  const page = shelves(cards, c, [])
  assert.equal(page.rows.at(-1)!.id, mine.id); assert.deepEqual(page.rows.at(-1)!.films.map((f) => f.id), [second]); assert.equal(page.rows.at(-1)!.href, undefined)
  assert.ok(!page.rows.some((r) => r.id === 'western')); assert.equal(page.rows.find((r) => r.id === 'horror')!.title, 'Fright night')
  assert.ok(page.rows.find((r) => r.id === 'horror')!.films.every((f) => f.genres.includes('horror')))
  // A collection whose only film gets hidden disappears instead of standing empty.
  assert.ok(!shelves(visible(cards, must(c, { do: 'hide', id: second, reason: 'Gone' })), c, []).rows.some((r) => r.id === mine.id))
  c = must(c, { do: 'drop', id: mine.id }); assert.ok(!rowsOf(c).some((r) => r.id === mine.id))
  c = must(c, { do: 'reset-rows' }); assert.equal(c.rows, null); assert.match(refused(c, { do: 'reset-rows' }), /already/)
  // With nothing decided the page is what it always was: every built-in shelf, and no film shown twice in the first rows.
  const plain = shelves(cards, empty(), [])
  assert.deepEqual(plain.rows.map((r) => r.title), SHELVES.map((s) => s.title)); assert.equal(plain.celebrated.length, 18)
  assert.equal(new Set([...plain.celebrated, ...plain.rows[0]!.films].map((f) => f.id)).size, 18 + plain.rows[0]!.films.length)
})

test('featured films lead the home page, in the owner’s order', () => {
  const films = catalogue().films
  const usual = leading(films, [], 20_000)
  assert.equal(usual.length, 5); assert.notDeepEqual(leading(films, [], 20_001).map((f) => f.id), usual.map((f) => f.id))
  const obscure = films.at(-1)!.id
  const led = leading(films, [obscure, usual[0]!.id, 'Q999999999999'], 20_000)
  assert.deepEqual(led.slice(0, 2).map((f) => f.id), [obscure, usual[0]!.id]); assert.equal(led.length, 5); assert.equal(new Set(led.map((f) => f.id)).size, 5)
  assert.equal(leading(films, films.slice(40, 52).map((f) => f.id), 1).length, 5)
  const page = shelves(catalogue().cards, { ...empty(), pins: [obscure] }, [])
  assert.equal(page.celebrated[0]!.id, obscure); assert.equal(page.celebrated.length, 18); assert.equal(new Set(page.celebrated.map((f) => f.id)).size, 18)
  // A featured film that has since been hidden is simply not there.
  assert.ok(leading(visible(films, { ...empty(), hidden: [{ id: obscure, reason: 'x', at: 0 }] }), [obscure], 20_000).every((f) => f.id !== obscure))
})
