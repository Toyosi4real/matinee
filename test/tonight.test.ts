import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import { decade, toCard, type Card, type Film, type Tree } from '../lib/film.ts'
import { namer } from '../lib/names.ts'
import { allowed, chance, emptyBrief, FEATURE, fit, fromParams, leftOut, parseTime, plan, programme, speaks, swap, toParams, type Brief, type Piece, type Programme } from '../lib/tonight.ts'

const films = JSON.parse(fs.readFileSync(new URL('../data/films.json', import.meta.url), 'utf8')) as Film[]
const tree = JSON.parse(fs.readFileSync(new URL('../data/tree.json', import.meta.url), 'utf8')) as Tree
const cards = films.map(toCard)
const name = namer(tree)
const brief = (change: Partial<Brief> = {}): Brief => ({ ...emptyBrief(), ...change })
const ids = (p: Programme): string[] => p.slots.map((s) => s.film.id)

/** Every way of choosing, tried one by one: the slowest possible planner, and so the one to check the quick one against. */
function tightest(pieces: Piece[], budget: number, gap: number, curtain: number, features: number, shorts: number): number {
  let best = Infinity
  for (let set = 1; set < 1 << pieces.length; set++) {
    const chosen = pieces.filter((_, i) => set & (1 << i))
    const f = chosen.filter((p) => p.feature).length
    if (f > features || chosen.length - f > shorts) continue
    const runs = chosen.reduce((n, p) => n + p.seconds + (p.feature ? gap : curtain), 0) - (f > 0 ? gap : curtain)
    if (runs <= budget) best = Math.min(best, budget - runs)
  }
  return best
}
const runs = (pieces: Piece[], chosen: number[], gap: number, curtain: number): number => chosen.reduce((n, i) => n + pieces[i]!.seconds + (pieces[i]!.feature ? gap : curtain), 0) - (chosen.some((i) => pieces[i]!.feature) ? gap : curtain)

test('tonight: the fit is the tightest there is, checked against trying every combination', () => {
  let n = 7
  const next = (): number => (n = (Math.imul(n, 1103515245) + 12345) >>> 0) / 4294967296
  for (let round = 0; round < 60; round++) {
    const pieces: Piece[] = Array.from({ length: 13 }, () => { const feature = next() < 0.5; return { feature, seconds: feature ? 2400 + Math.floor(next() * 5400) : 120 + Math.floor(next() * 2200), worth: next() } })
    const budget = 1500 + Math.floor(next() * 14000)
    const [gap, curtain] = round % 3 === 0 ? [0, 0] : [600, 60]
    const [features, shorts] = [1 + (round % 3), 1 + (round % 2)]
    const chosen = fit(pieces, { budget, gap, curtain, features, shorts })
    const least = tightest(pieces, budget, gap, curtain, features, shorts)
    if (least === Infinity) { assert.deepEqual(chosen, []); continue }
    assert.equal(new Set(chosen).size, chosen.length, 'no film twice')
    assert.ok(chosen.filter((i) => pieces[i]!.feature).length <= features && chosen.filter((i) => !pieces[i]!.feature).length <= shorts)
    assert.equal(budget - runs(pieces, chosen, gap, curtain), least, `round ${round}`)
    // Given a little slack to choose better films with, it never uses more than that and never runs over.
    const eased = fit(pieces, { budget, gap, curtain, features, shorts, tolerance: 120 })
    const spare = budget - runs(pieces, eased, gap, curtain)
    assert.ok(spare >= 0 && spare <= least + 120)
    const mean = (set: number[]): number => set.reduce((v, i) => v + pieces[i]!.worth * pieces[i]!.seconds, 0) / set.reduce((v, i) => v + pieces[i]!.seconds, 0)
    assert.ok(mean(eased) >= mean(chosen) - 1e-9)
  }
  assert.deepEqual(fit([{ seconds: 500, feature: false, worth: 1 }], { budget: 400, gap: 0, curtain: 0, features: 1, shorts: 1 }), [])
  assert.deepEqual(fit([], { budget: 4000, gap: 600, curtain: 60, features: 1, shorts: 2 }), [])
})

test('tonight: a night never runs over, wastes little, and its clock adds up', () => {
  for (const minutes of [12, 25, 45, 70, 90, 120, 150, 185, 240, 330, 480]) for (const gap of [0, 10]) for (const seed of [1, 2, 3]) {
    const p = plan(cards, brief({ minutes, gap, seed }), { name })
    const at = `${minutes} min, gap ${gap}, seed ${seed}`
    assert.ok(p.slots.length >= 1 && p.slots.length <= 5, at)
    assert.ok(p.spare >= 0, `${at}: over by ${-p.spare}`)
    assert.ok(p.spare <= 180, `${at}: ${p.spare} s unused`)
    assert.equal(new Set(ids(p)).size, p.slots.length)
    let clock = 0
    p.slots.forEach((s, i) => {
      assert.equal(s.start, clock); assert.equal(s.end, s.start + s.film.seconds)
      const last = i === p.slots.length - 1
      assert.equal(s.pause, last ? 0 : s.film.seconds >= FEATURE ? gap * 60 : Math.min(60, gap * 60))
      clock = s.end + s.pause
    })
    assert.equal(p.total, p.slots.at(-1)!.end); assert.equal(p.spare, minutes * 60 - p.total)
  }
})

test('tonight: the evening has a shape, shorts first and the best-known feature last', () => {
  for (const minutes of [100, 150, 200, 280, 400]) for (const seed of [4, 5, 6, 7]) {
    const p = plan(cards, brief({ minutes, seed }), { name })
    const roles = p.slots.map((s) => s.role)
    const features = p.slots.filter((s) => s.film.seconds >= FEATURE)
    assert.ok(features.length >= 1, `${minutes} min has a feature`)
    assert.equal(roles.at(-1), 'main'); assert.equal(roles.filter((r) => r === 'main').length, 1)
    assert.ok(features.every((s) => s.film.fame <= features.at(-1)!.film.fame))
    const first = roles.findIndex((r) => r === 'feature' || r === 'main')
    assert.ok(roles.slice(0, first).every((r) => r === 'opener') && first <= 2)
    assert.ok(p.slots.every((s) => (s.film.seconds >= FEATURE) === (s.role === 'feature' || s.role === 'main')))
    // Anything short after the first feature stands between two features.
    roles.forEach((r, i) => { if (i > first && r !== 'feature' && r !== 'main') { assert.equal(r, 'interlude'); assert.ok(i < roles.length - 1) } })
  }
  const shorts = plan(cards, brief({ minutes: 30, seed: 2 }), { name })
  assert.ok(shorts.slots.every((s) => s.role === 'short' && s.film.seconds < FEATURE))
  assert.ok(shorts.slots.every((s, i) => i === 0 || shorts.slots[i - 1]!.film.seconds <= s.film.seconds))
  // The order belongs to the films, not to the order they were handed over in.
  const p = plan(cards, brief({ minutes: 240, seed: 9 }), { name })
  assert.deepEqual(ids(programme(cards, p.slots.map((s) => s.film).reverse(), brief({ minutes: 240, seed: 9 }), name)), ids(p))
})

test('tonight: the same seed gives the same night, and another seed another', () => {
  const b = brief({ minutes: 170, mood: 'laugh', seed: 4242 })
  assert.deepEqual(plan(cards, b, { name }), plan([...cards], structuredClone(b), { name }))
  const nights = new Set([1, 2, 3, 4, 5, 6].map((seed) => ids(plan(cards, { ...b, seed })).join()))
  assert.ok(nights.size >= 5)
  assert.equal(chance('Q1', 5), chance('Q1', 5)); assert.notEqual(chance('Q1', 5), chance('Q1', 6))
  for (const id of ['Q1', 'Q152350', 'Q99']) assert.ok(chance(id, 77) >= 0 && chance(id, 77) < 1)
})

test('tonight: wishes are kept: mood, wanted and avoided genres, decades and languages', () => {
  const dark = plan(cards, brief({ minutes: 200, mood: 'dark', seed: 3 }), { name })
  assert.ok(dark.slots.filter((s) => s.film.seconds >= FEATURE).every((s) => s.film.moods.includes('dark')))
  assert.match(dark.slots.at(-1)!.why, /Fits “Dark and stylish”/)
  const b = brief({ minutes: 150, seed: 8, want: { genre: ['comedy', 'western'], decade: ['1930', '1940'], language: [] }, avoid: { genre: ['romance'], decade: [], language: ['silent', 'Russian'] } })
  const p = plan(cards, b, { name })
  assert.ok(p.slots.length >= 1 && p.spare >= 0)
  for (const { film } of p.slots) {
    assert.ok(film.genres.includes('comedy') || film.genres.includes('western')); assert.ok(!film.genres.includes('romance'))
    assert.ok([1930, 1940].includes(decade(film.year))); assert.ok(!film.silent && !film.languages.includes('Russian')); assert.ok(allowed(film, b))
  }
  const silent = plan(cards, brief({ minutes: 90, seed: 1, want: { genre: [], decade: [], language: ['silent'] } }), { name })
  assert.ok(silent.slots.every((s) => s.film.silent)); assert.deepEqual(speaks({ silent: true, languages: ['English'] }), ['silent'])
  // Wishes no film can meet give an empty night, not a wrong one.
  assert.deepEqual(plan(cards, brief({ want: { genre: ['no-such-genre'], decade: [], language: [] } })).slots, [])
})

test('tonight: each pick says why, in words taken from the catalogue', () => {
  const p = plan(cards, brief({ minutes: 150, seed: 11 }), { name })
  for (const s of p.slots) {
    assert.match(s.why, new RegExp(`: an? ${s.film.year} (silent )?film`))
    if (s.film.directors[0]) assert.ok(s.why.includes(`film by ${s.film.directors[0]}`), s.why)
    assert.match(s.why, s.role === 'opener' ? new RegExp(`^An? ${Math.max(1, Math.round(s.film.seconds / 60))}-minute opener: `) : /^The main feature: /)
    assert.ok(!/undefined|NaN|  /.test(s.why) && s.why.endsWith('.'), s.why)
  }
  const famous = [...cards].sort((a, b) => b.fame - a.fame)[0]!
  assert.match(programme(cards, [famous], brief(), name).slots[0]!.why, /Among the 10 best-known films here\.$/)
  const western = plan(cards, brief({ minutes: 100, seed: 2, want: { genre: ['western'], decade: [], language: [] } }), { name })
  assert.match(western.slots.at(-1)!.why, /, filed under Western\./)
})

test('tonight: watched films stay out, a locked film stays in, and a swap changes one film only', () => {
  const b = brief({ minutes: 160, seed: 21 })
  const first = plan(cards, b, { name })
  const again = plan(cards, b, { name, seen: ids(first) })
  assert.ok(ids(again).every((id) => !ids(first).includes(id))); assert.ok(again.spare >= 0 && again.spare <= 180)
  // Locked: the feature stays through a reshuffle and a shorter evening is still filled around it.
  const main = first.slots.at(-1)!.film
  for (const seed of [22, 23, 24]) {
    const around = plan(cards, { ...b, seed }, { name, keep: [main.id] })
    assert.ok(ids(around).includes(main.id)); assert.ok(around.spare >= 0 && around.spare <= 180); assert.equal(new Set(ids(around)).size, around.slots.length)
  }
  const tight = plan(cards, { ...b, minutes: Math.ceil(main.seconds / 60) + 1 }, { name, keep: [main.id] })
  assert.deepEqual(ids(tight), [main.id])
  // A locked film too long for the time left gives way.
  assert.ok(!ids(plan(cards, { ...b, minutes: 30 }, { name, keep: [main.id] })).includes(main.id))
  // Swapping, for every place in turn.
  for (const out of ids(first)) {
    const next = swap(cards, b, ids(first), out, { name })!
    assert.ok(next, `an alternative for ${out}`)
    assert.equal(next.slots.length, first.slots.length); assert.ok(next.spare >= 0)
    assert.deepEqual(ids(next).filter((id) => !ids(first).includes(id)).length, 1); assert.ok(!ids(next).includes(out))
    const fresh = next.slots.find((s) => !ids(first).includes(s.film.id))!.film
    assert.equal(fresh.seconds >= FEATURE, cards.find((f) => f.id === out)!.seconds >= FEATURE)
    // Asked again, it offers something it has not offered before.
    const third = swap(cards, b, ids(next), fresh.id, { name, skip: [out] })!
    assert.ok(third && !ids(third).includes(out) && !ids(third).includes(fresh.id))
  }
  assert.equal(swap(cards, b, ids(first), 'Q0'), null)
  const only = cards.filter((f) => f.seconds < FEATURE).slice(0, 1)
  assert.equal(swap(only, brief({ minutes: 20 }), [only[0]!.id], only[0]!.id), null)
})

test('tonight: the time can be typed as a length or as an hour to be done by', () => {
  const now = 20 * 60 + 45
  const length = (text: string): number | undefined => { const r = parseTime(text, now); return r?.until === null ? r.minutes : undefined }
  for (const [text, minutes] of [['2h30', 150], ['2 h 30', 150], ['2 h 30 min', 150], ['2h 30m', 150], ['2 hours and 15 minutes', 135], ['1 hour 1 minute', 61], ['2 hours and 1 minute', 121], ['1.5h', 90], ['1,5 hours', 90], ['3 hrs', 180], ['150 min', 150], ['95m', 95], ['90', 90], ['2', 120], ['2:30', 150], ['  1 hour ', 60], ['12 hours', 480]] as const) assert.equal(length(text), minutes, text)
  for (const [text, until, minutes] of [['until 23:15', 1395, 150], ['till 23.15', 1395, 150], ['by 11pm', 1380, 135], ['11:30 pm', 1410, 165], ['until midnight', 0, 195], ['until 1am', 60, 255], ['23:15', 1395, 150], ['21h30', 1290, 45], ['by 1 a.m.', 60, 255], ['until 09:00', 540, 480]] as const) assert.deepEqual(parseTime(text, now), { minutes, until }, text)
  // An hour with no am or pm, said at a quarter to nine in the evening, is tonight's when the morning's is out of reach.
  for (const [text, until, minutes] of [['by 11', 1380, 135], ['until 11:30', 1410, 165], ['11:30', 1410, 165], ['until 12', 0, 195], ['till 9', 1260, 15], ['until 2', 120, 315], ['until 8', 480, 480], ['by 11am', 660, 480]] as const) assert.deepEqual(parseTime(text, now), { minutes, until }, text)
  assert.deepEqual(parseTime('until 11', 9 * 60), { minutes: 120, until: 660 }, 'in the morning, eleven is this morning')
  for (const bad of ['', 'soon', '5 min', 'until 25:00', 'until 20:50', '13pm', '2:75', '-3', 'until']) assert.equal(parseTime(bad, now), null, bad)
})

test('tonight: a link carries the whole night and survives being tampered with', () => {
  const night = { brief: brief({ minutes: 195, mood: 'scare', gap: 5, seed: 99, want: { genre: ['horror'], decade: ['1920', '1930'], language: ['silent'] }, avoid: { genre: ['comedy'], decade: [], language: ['Russian'] } }), until: 1395, at: 1200, seen: true, films: ['Q1', 'Q22', 'Q333'], kept: ['Q22'], showing: 2 }
  assert.deepEqual(fromParams(new URLSearchParams(toParams(night))), night)
  const plain = { brief: brief({ seed: 5 }), until: null, at: null, seen: false, films: [], kept: [], showing: null }
  assert.equal(toParams(plain), 't=150&seed=5'); assert.deepEqual(fromParams(new URLSearchParams(toParams(plain))), plain)
  const odd = fromParams(new URLSearchParams('t=99999&i=7&seed=-3.9&u=2575&at=xx&f=Q1.<script>.Q1.q2.Q3&k=Q3.Q9&g=horror&ng=horror&mood=&n=2'))
  assert.equal(odd.brief.minutes, 480); assert.equal(odd.brief.gap, 10); assert.equal(odd.brief.seed, 3); assert.equal(odd.until, null); assert.equal(odd.at, null)
  assert.deepEqual(odd.films, ['Q1', 'Q3']); assert.equal(odd.showing, null); assert.deepEqual(odd.kept, ['Q3']); assert.deepEqual(odd.brief.avoid.genre, [])
  assert.equal(fromParams(new URLSearchParams('t=abc')).brief.minutes, 150)
  // A link to a night gives the same films to whoever opens it, whatever they have watched.
  const made = plan(cards, night.brief, { name })
  const opened = fromParams(new URLSearchParams(toParams({ ...night, films: ids(made) })))
  assert.deepEqual(ids(programme(cards, opened.films.map((id) => cards.find((f) => f.id === id)!), opened.brief, name)), ids(made))
})

test('tonight: asking for watched films does not bring back the ones marked "not for me"', () => {
  assert.deepEqual(leftOut(['Q1', 'Q2'], ['Q2', 'Q3'], false), ['Q1', 'Q2', 'Q3'])
  assert.deepEqual(leftOut(['Q1', 'Q2'], ['Q2', 'Q3'], true), ['Q2', 'Q3'])
})

test('the time there is may be said in words', () => {
  const said = { 'an hour': 60, 'Half an hour': 30, 'an hour and a half': 90, 'two hours': 120, '2 and a half hours': 150, 'three hours and a half': 210, 'one hour 20': 80 }
  for (const [text, minutes] of Object.entries(said)) assert.deepEqual(parseTime(text, 1200), { minutes, until: null }, text)
  for (const text of ['half', 'an', 'nine hours and', 'a film']) assert.equal(parseTime(text, 1200), null, text)
})
