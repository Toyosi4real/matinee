import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import { browse, emptyQuery, fromParams, score, toParams, toggle, arrange } from '../lib/browse.ts'
import { choiceFor, tabFor } from '../lib/tab-keys.ts'
import { nextSize } from '../lib/picture.ts'
import { excerpt, split } from '../lib/text.ts'
import { captionsAtStart, captionsOn } from '../lib/captions.ts'
import { pairFor } from '../lib/double-bill.ts'
import { clock, runtime, still, toCard, type Film, type Tree } from '../lib/film.ts'
import { fill, read, valid } from '../lib/my-sources.ts'
import { namer, reason } from '../lib/names.ts'
import { lines } from '../lib/poster.ts'
import { alike, recommend } from '../lib/recommend.ts'
import { codeIn, follow, paced, target } from '../lib/room.ts'
import { findScenes, marked, plain, type Script } from '../lib/scenes.ts'
import { isOurStill, stillUrl } from '../lib/still.ts'
import { didYouMean, distance } from '../lib/spelling.ts'
import { act, load, merge, pack, parse, unfinished, unpack } from '../lib/store.ts'

const films = JSON.parse(fs.readFileSync(new URL('../data/films.json', import.meta.url), 'utf8')) as Film[]
const cards = films.map(toCard)
const names = (_: string, v: string): string => v

test('the catalogue is whole: every film can be played and has a unique id', () => {
  assert.ok(films.length > 3000)
  assert.equal(new Set(films.map((f) => f.id)).size, films.length)
  for (const f of films) { assert.match(f.id, /^Q\d+$/); assert.ok(f.video.sizes.length > 0 || f.video.original, f.title); assert.ok(f.video.seconds > 0, f.title) }
})

test('filters combine, and the counts beside each choice are the counts you get', () => {
  const horror = browse(cards, toggle(emptyQuery(), 'genre', 'horror'))
  assert.ok(horror.total > 50 && horror.films.every((f) => f.genres.includes('horror')))
  const [decade, count] = [...horror.counts.decade].sort((a, b) => b[1] - a[1])[0]!
  const narrowed = browse(cards, toggle(toggle(emptyQuery(), 'genre', 'horror'), 'decade', decade))
  assert.equal(narrowed.total, count)
  // Two choices in one group widen the list; choices in different groups narrow it.
  const either = browse(cards, toggle(toggle(emptyQuery(), 'genre', 'horror'), 'genre', 'western'))
  assert.ok(either.total > horror.total)
})

test('every sort order is really in order', () => {
  const by = (sort: 'newest' | 'oldest' | 'longest' | 'shortest' | 'az') => browse(cards, { ...emptyQuery(), sort }).films
  const rising = (list: number[]): boolean => list.every((v, i) => i === 0 || list[i - 1]! <= v)
  assert.ok(rising(by('oldest').map((f) => f.year)))
  assert.ok(rising(by('newest').map((f) => -f.year)))
  assert.ok(rising(by('shortest').map((f) => f.minutes)))
  assert.ok(rising(by('longest').map((f) => -f.minutes)))
  assert.equal(by('az').length, cards.length)
  const a = browse(cards, { ...emptyQuery(), sort: 'surprise', seed: 7 }).films.slice(0, 20).map((f) => f.id)
  assert.deepEqual(a, browse(cards, { ...emptyQuery(), sort: 'surprise', seed: 7 }).films.slice(0, 20).map((f) => f.id))
  assert.notDeepEqual(a, browse(cards, { ...emptyQuery(), sort: 'surprise', seed: 8 }).films.slice(0, 20).map((f) => f.id))
})

test('a search finds a film by title, with or without accents, and a link keeps the whole query', () => {
  const nosferatu = cards.find((f) => f.title === 'Nosferatu')!
  assert.ok(score(nosferatu, 'nosferatu') > 0 && score(nosferatu, 'NOSFÉRATU') > 0)
  assert.equal(score(nosferatu, 'zzzz qqqq'), 0)
  // The language spoken is something people type too. A silent film speaks none.
  assert.ok(browse(cards, { ...emptyQuery(), text: 'russian comedy' }).films.every((f) => f.genres.includes('comedy') || f.branches.some((b) => b.includes('comedy')) || /comedy/i.test(f.title)))
  assert.ok(score({ ...nosferatu, silent: false, languages: ['Hindi'] }, 'hindi') > 0); assert.equal(score({ ...nosferatu, silent: true, languages: ['Hindi'] }, 'hindi'), 0)
  // An apostrophe may be typed, left out or swallowed, and letters such as ø and ł are found by the ones on every keyboard.
  const called = (title: string, director = ''): (typeof cards)[number] => ({ ...nosferatu, title, directors: director ? [director] : [], cast: [] })
  for (const q of ["the devil's needle", 'the devils needle', 'devil s needle', 'devils']) assert.ok(score(called("The Devil's Needle"), q) > 0, q)
  assert.ok(score(called("The Devil's Needle"), 'the devils needle') > 1000)
  for (const q of ["l'arroseur arrose", 'larroseur', 'arroseur']) assert.ok(score(called('L’Arroseur arrosé'), q) > 0, q)
  assert.ok(score(called('Kærlighed', 'Jørgen Łukasz'), 'kaerlighed jorgen lukasz') > 0)
  // Nothing typed leaves the whole list; typing only punctuation asks for something no film has.
  assert.equal(browse(cards, { ...emptyQuery(), text: '  ' }).total, cards.length); assert.equal(browse(cards, { ...emptyQuery(), text: '?!' }).total, 0)
  const q = { ...toggle(toggle(emptyQuery(), 'genre', 'comedy'), 'decade', '1920'), text: 'keaton', sort: 'oldest' as const, arrange: 'decade' as const }
  const back = fromParams(new URLSearchParams(toParams(q)))
  assert.deepEqual({ ...back, seed: 0 }, { ...q, seed: 0 })
  assert.ok(arrange(browse(cards, q).films, 'decade').every((s) => s.films.length > 0))
})

test('a search may be put the way people say it', () => {
  const ids = (text: string): string[] => browse(cards, { ...emptyQuery(), text, sort: 'az' }).films.map((f) => f.id).sort()
  for (const [said, meant] of [['horror movies', 'horror'], ['films by chaplin', 'chaplin'], ['movies with buster keaton', 'buster keaton'], ['films from germany', 'germany'], ['documentaries', 'documentary'], ['silent comedies', 'silent comedy']] as const) assert.deepEqual(ids(said), ids(meant), said)
  assert.equal(score({ ...cards[0]!, title: 'Nosferatu', directors: [], cast: [], genres: [], branches: [] }, 'films by'), 0)
})

test('everybody named on a film’s page can be searched for, not only the first few', () => {
  const big = films.find((f) => f.cast.length > 10)!
  const last = big.cast.at(-1)!
  const { films: found } = browse(cards, toggle(emptyQuery(), 'actor', last))
  assert.ok(found.some((f) => f.id === big.id)); assert.ok(score(cards.find((c) => c.id === big.id)!, last) > 0)
})

test('a misspelt search is answered with one that finds something', () => {
  assert.equal(distance('kitten', 'sitting', 3), 3); assert.equal(distance('ab', 'ba', 2), 1); assert.equal(distance('short', 'much longer', 2), 3); assert.equal(distance('same', 'same', 1), 0)
  for (const [typed, meant] of [['nosferatoo', 'nosferatu'], ['charly chaplin', 'charlie chaplin'], ['dr caligary', 'dr caligari'], ['Buster Keeton', 'buster keaton'], ['Fritz Lnag', 'fritz lang']] as const) assert.equal(didYouMean(cards, typed), meant)
  // Nothing close, too short to guess at, nothing at all, or a search that works: no guess.
  for (const typed of ['nosferatu', 'xqzwvk', 'zq', '', '?!', 'one two three four five six seven']) assert.equal(didYouMean(cards, typed), null, typed)
})

test('suggestions say why, never repeat what was watched, and avoid what was disliked', () => {
  const nosferatu = cards.find((f) => f.title === 'Nosferatu')!
  const picks = recommend(cards, { liked: [nosferatu.id], disliked: [], watched: [nosferatu.id] }, names, 12)
  assert.equal(picks.length, 12)
  assert.ok(picks.every((p) => p.film.id !== nosferatu.id && p.because.film.id === nosferatu.id && p.because.share.length > 0))
  const without = recommend(cards, { liked: [nosferatu.id], disliked: [picks[0]!.film.id], watched: [] }, names, 12)
  assert.ok(without.every((p) => p.film.id !== picks[0]!.film.id))
  assert.ok(alike(cards, nosferatu, names, 6).every((p) => p.film.id !== nosferatu.id))
  assert.deepEqual(recommend(cards, { liked: [], disliked: [], watched: [] }, names), [])
})

test('saved data survives rubbish in storage', () => {
  for (const bad of [null, '', '{', '[]', '{"likes":5,"history":"x"}', '{"history":[{"id":1}]}']) { const s = parse(bad); assert.ok(Array.isArray(s.history) && Array.isArray(s.liked ?? [])) }
  assert.deepEqual(unfinished({ ...parse(null), history: [{ id: 'Q1', seconds: 300, length: 3000, at: 1 }, { id: 'Q2', seconds: 2990, length: 3000, at: 1 }, { id: 'Q3', seconds: 5, length: 3000, at: 1 }] } as never).map((h) => h.id), ['Q1'])
})

test('what is saved stays for the visit when the browser will not store it', () => {
  const kept = new Map<string, string>()
  let full = false
  let off = false
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k: string) => { if (off) throw new Error('SecurityError'); return kept.get(k) ?? null },
    setItem: (k: string, v: string) => { if (off || full) throw new Error('QuotaExceededError'); kept.set(k, v) },
  } })
  act.like('Q1')
  assert.deepEqual(parse(kept.get('matinee')!).liked, ['Q1'])
  full = true
  act.like('Q2'); act.later('Q3')
  assert.deepEqual(load().liked, ['Q2', 'Q1']); assert.deepEqual(load().later, ['Q3'])
  full = false
  act.like('Q4') // room again: everything from the visit is written, not just the last change
  assert.deepEqual(parse(kept.get('matinee')!).liked, ['Q4', 'Q2', 'Q1']); assert.deepEqual(parse(kept.get('matinee')!).later, ['Q3'])
  off = true
  act.later('Q5'); act.dislike('Q1')
  assert.deepEqual(load().later, ['Q5', 'Q3']); assert.deepEqual(load().liked, ['Q4', 'Q2']); assert.deepEqual(load().disliked, ['Q1'])
})

test('a kept copy of the library comes back whole, and adds to what is there without taking anything away', () => {
  const film = (id: string, at: number, seconds: number): { id: string; at: number; seconds: number; length: number } => ({ id, at, seconds, length: 3000 })
  const old = { liked: ['Q1', 'Q2'], disliked: ['Q3', 'Q9'], later: ['Q4'], name: 'Ann', history: [film('Q5', 50, 100), film('Q6', 40, 900)], lists: [{ id: 'a', name: 'Horror', films: ['Q1'] }, { id: 'b', name: 'Shorts', films: ['Q7'] }] }
  assert.deepEqual(unpack(pack(old)), old)
  assert.deepEqual(merge(parse(null), old), old)
  assert.deepEqual(merge(old, old), old)
  const now = { liked: ['Q9'], disliked: ['Q2'], later: ['Q8'], name: '', history: [film('Q6', 60, 1200)], lists: [{ id: 'a', name: 'Fright night', films: ['Q8'] }] }
  assert.deepEqual(merge(now, old), {
    liked: ['Q9', 'Q1'], disliked: ['Q2', 'Q3'], later: ['Q8', 'Q4'], name: 'Ann', history: [film('Q6', 60, 1200), film('Q5', 50, 100)],
    lists: [{ id: 'a', name: 'Fright night', films: ['Q8', 'Q1'] }, { id: 'b', name: 'Shorts', films: ['Q7'] }],
  })
  for (const other of ['', '{', 'null', '[]', '{"liked":["Q1"]}', '"library"']) assert.equal(unpack(other), null, other)
})

test('a list can be given another name, but not an empty one', () => {
  act.newList('Horor', 'Q1'); act.newList('Other')
  const [a, b] = load().lists.slice(-2)
  act.renameList(a!.id, '  Horror night '); assert.deepEqual(load().lists.slice(-2), [{ ...a, name: 'Horror night' }, b])
  act.renameList(a!.id, '   '); assert.equal(load().lists.at(-2)!.name, 'Horror night')
  act.dropList(a!.id); act.dropList(b!.id)
})

test('clearing the history forgets what was watched and nothing else', () => {
  act.progress('Q7', 120, 3000); act.progress('Q8', 60, 3000)
  const before = load()
  assert.deepEqual(before.history.map((h) => h.id), ['Q8', 'Q7'])
  act.forgetAll()
  assert.deepEqual(load(), { ...before, history: [] })
})

test('subtitles stay off once they are switched off, and switching them on always picks a language the film has', () => {
  const both = [{ lang: 'de' }, { lang: 'en' }, { lang: 'fr' }]
  assert.equal(captionsAtStart(both, 'fr', false), 'fr'); assert.equal(captionsAtStart(both, 'fr', true), ''); assert.equal(captionsAtStart(both, 'ja', false), ''); assert.equal(captionsAtStart(both, '', false), '')
  assert.equal(captionsOn(both, 'fr'), 'fr'); assert.equal(captionsOn(both, 'ja'), 'en'); assert.equal(captionsOn([{ lang: 'de' }], 'fr'), 'de'); assert.equal(captionsOn([], 'fr'), '')
})

test('a text is shortened at the end of a sentence or a word, never in the middle of one', () => {
  assert.equal(excerpt('Short enough.', 20), 'Short enough.')
  assert.equal(excerpt('A count travels by sea. The town does not know yet.', 30), 'A count travels by sea.')
  assert.equal(excerpt('No. A count travels by sea to a town that does not know yet', 30), 'No. A count travels by sea to…')
  assert.equal(excerpt('A silent film by F. W. Murnau of Germany', 24), 'A silent film by F. W…')
  assert.equal(excerpt('A count travels,  then rests a while in the town', 17), 'A count travels…')
  assert.equal(excerpt('x'.repeat(50), 20), `${'x'.repeat(19)}…`)
  for (const f of films.slice(0, 500)) { const s = excerpt(f.summary, 180); assert.ok(s.length <= 181 && (s.endsWith('…') ? f.summary.replace(/\s+/g, ' ').startsWith(s.slice(0, -1)) : true), f.title) }
})

test('a long text is split into a beginning and the rest, with nothing lost or said twice', () => {
  assert.deepEqual(split('Born in  Oslo in 1890. She made films.\n\nThen she stopped.', 24), ['Born in Oslo in 1890.', 'She made films.\n\nThen she stopped.'])
  assert.deepEqual(split('Born in Oslo, and then moved to Berlin', 16), ['Born in Oslo…', ', and then moved to Berlin'])
  assert.deepEqual(split('A short life.', 50), ['A short life.', '']); assert.deepEqual(split('', 50), ['', ''])
})

test('the arrow keys go round a row of tabs', () => {
  assert.deepEqual(['ArrowRight', 'ArrowLeft', 'Home', 'End', 'Enter'].map((k) => tabFor(k, 2, 3)), [0, 1, 0, 2, null])
  assert.equal(tabFor('ArrowLeft', 0, 3), 2)
})

test('the arrow keys go through a menu, and keys that are not for it are left alone', () => {
  assert.deepEqual(['ArrowDown', 'ArrowUp', 'Home', 'End'].map((k) => choiceFor(k, 0, 4)), [1, 3, 0, 3])
  assert.equal(choiceFor('ArrowDown', 3, 4), 0)
  for (const k of ['ArrowRight', 'ArrowLeft', 'Enter', ' ', 'constructor']) assert.equal(choiceFor(k, 0, 4), null, k)
})

test('small helpers', () => {
  assert.equal(runtime(45), '45 min'); assert.equal(runtime(120), '2 h'); assert.equal(runtime(92), '1 h 32 min')
  assert.equal(clock(75), '1:15'); assert.equal(clock(3725), '1:02:05')
  assert.ok(lines('The Cabinet of Dr. Caligari').length <= 4 && lines('The Cabinet of Dr. Caligari').join(' ') === 'The Cabinet of Dr. Caligari')
  const long = lines('The Dover Boys at Pimento University or The Rivals of Roquefort Hall')
  assert.equal(long.length, 6); assert.equal(long.at(-1), 'Roquefort…') // cut short, and it says so
  assert.equal(stillUrl('A b.webm', 12, 500), 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/37/A_b.webm/500px-seek%3D12-A_b.webm.jpg')
})

test('only the one frame of a film that the site shows can be asked for', () => {
  const film = films[0]!
  const frame = Number(new URLSearchParams(still({ id: film.id, seconds: film.video.seconds }).split('?')[1]).get('t'))
  for (const width of [330, 500, 960, 1280]) assert.ok(isOurStill(film.video.seconds, frame, width), String(width))
  // Any other second, a width of its own or a number that is not one would each be a new picture to fetch and keep.
  for (const [second, width] of [[frame + 1, 500], [0, 500], [frame, 501], [frame, 5000], [NaN, 500], [frame + 0.5, 500], [-frame, 500]] as const) assert.equal(isOurStill(film.video.seconds, second, width), false, `${second} ${width}`)
})

test('stored values are shown in words, and a reason reads as a sentence', () => {
  const tree = JSON.parse(fs.readFileSync(new URL('../data/tree.json', import.meta.url), 'utf8')) as Tree
  const name = namer(tree)
  assert.equal(name('genre', 'science-fiction'), tree.genres.find((g) => g.id === 'science-fiction')!.name)
  assert.equal(name('decade', '1920'), '1920s'); assert.equal(name('length', 'long'), 'Over 2 hours'); assert.equal(name('director', 'Fritz Lang'), 'Fritz Lang')
  const why = reason(tree)
  assert.equal(why('director', 'Fritz Lang'), 'also directed by Fritz Lang'); assert.equal(why('decade', '1920'), 'also from the 1920s')
  for (const country of ['United States', 'Soviet Union', 'Netherlands', 'Philippines', 'Ottoman Empire', 'Republic of Ireland', "Mongolian People's Republic", 'Dutch East Indies']) assert.equal(why('country', country), `also from the ${country}`)
  for (const country of ['France', 'India', 'South Korea', 'New Zealand']) assert.equal(why('country', country), `also from ${country}`)
})

test('a room clock: everyone works out the same moment', () => {
  const s = { film: 'Q1', playing: true, position: 40, at: 10_000, by: '', holding: false }
  assert.equal(target(s, 0, 12_000), 42)
  assert.equal(target(s, 500, 11_500), 42) // a clock half a second behind the server
  assert.equal(target({ ...s, playing: false }, 0, 99_000), 40)
  assert.equal(target(s, 0, 5_000), 40) // never before the moment it was started from
})

test('a room code is read however it was typed or pasted', () => {
  for (const text of ['ABC234', ' abc234 ', 'abc 234', 'ABC-234', 'http://localhost:4800/room/abc234', 'localhost:4800/room/ABC234?x=1']) assert.equal(codeIn(text), 'ABC234', text)
  for (const text of ['', 'ABC23', 'ABC2345', 'ABC23!', 'http://localhost:4800/film/Q1', 'https://example.com']) assert.equal(codeIn(text), null, text)
})

test('dragging along the film sends the room a few places, and always the last one', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const sent: number[] = []
  const seek = paced((n: number) => sent.push(n), 200)
  for (let n = 1; n <= 60; n++) { seek(n); t.mock.timers.tick(16) } // a drag of about a second, at sixty places a second
  assert.ok(sent.length <= 6 && sent[0] === 1, sent.join())
  const rest = (): void => { for (let i = 0; i < 5; i++) t.mock.timers.tick(200) }
  rest()
  assert.equal(sent.at(-1), 60)
  const before = sent.length
  seek(70); seek(71); seek.stop(); rest()
  assert.deepEqual(sent.slice(before), [70]) // the film was paused before the last place was sent
})

test('a room does not start the film again when it has ended', () => {
  const s = { film: 'Q1', playing: true, position: 40, at: 10_000, by: '', holding: false }
  assert.deepEqual(follow(s, 0, { at: 42, length: 60, paused: true }, 12_000), { seek: null, play: true, pause: false })
  assert.deepEqual(follow(s, 0, { at: 30, length: 60, paused: false }, 12_000), { seek: 42, play: false, pause: false })
  // The room's clock runs on past the end. A video that has ended would begin again if it were told to play.
  assert.deepEqual(follow(s, 0, { at: 60, length: 60, paused: true }, 90_000), { seek: null, play: false, pause: false })
  assert.deepEqual(follow(s, 0, { at: 10, length: 60, paused: true }, 90_000), { seek: 59.7, play: false, pause: false }) // arriving after the end
  assert.deepEqual(follow({ ...s, playing: false }, 0, { at: 42, length: 60, paused: false }, 12_000), { seek: 40, play: false, pause: true })
})

const script: Script = { lang: 'en', lines: [[10, 'Good evening.'], [14, 'I never drink…'], [17, 'wine.'], [60, 'Listen to them, children of the night.'], [64, 'What music they make!'], [300, 'The night is young']] }
test('scene search finds what is said, across split subtitles, and puts the exact words first', () => {
  assert.equal(plain('  Élan — vital!  '), 'elan vital')
  const found = findScenes([['Q1', script]], 'children of the night')
  assert.equal(found[0]!.seconds, 58); assert.ok(found[0]!.exact); assert.equal(found[0]!.after, 'What music they make!')
  const split = findScenes([['Q1', script]], 'never drink wine')
  assert.equal(split.length, 1); assert.equal(split[0]!.seconds, 12); assert.match(split[0]!.text, /drink… wine/)
  assert.equal(findScenes([['Q1', { lang: 'en', lines: [[5, "They're coming to get you, Barbara!"]] }]], 'theyre coming').length, 1)
  assert.deepEqual(marked('I never drink… wine.', 'drink wine').filter((p) => p.hit).map((p) => p.text), ['drink', 'wine'])
  assert.deepEqual(findScenes([['Q1', script]], 'zeppelin'), [])
  assert.deepEqual(findScenes([['Q1', script]], 'a'), [])
  assert.equal(findScenes([['Q1', script], ['Q2', script]], 'night', { each: 1 }).length, 2)
})

test('a double bill prefers a shared person, then shared kinds of film', () => {
  const chaplin = cards.find((f) => f.directors.includes('Charlie Chaplin') && f.minutes >= 45)!
  const byPerson = pairFor(cards, { genres: ['horror'], people: ['charlie chaplin'] }, (g) => g)!
  assert.ok([...byPerson.film.directors, ...byPerson.film.cast].includes('Charlie Chaplin')); assert.match(byPerson.why, /Charlie Chaplin/)
  const byKind = pairFor(cards, { genres: ['western'], people: [] }, (g) => g)!
  assert.ok(byKind.film.genres.includes('western') && byKind.film.minutes >= 45)
  assert.equal(pairFor(cards, { genres: [], people: [], ids: [chaplin.id] }, (g) => g)!.film.id, chaplin.id)
  assert.equal(pairFor(cards, { genres: ['no-such-genre'], people: [] }, (g) => g), null)
})

test('a source somebody adds must be a real web address and cannot carry a script', () => {
  assert.ok(valid('https://example.com/search?q={title}')); assert.ok(valid('http://192.168.1.20:8096/web/#/search?query={title}'))
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'http://example.com/x', 'ftp://example.com', 'not a link', '']) assert.equal(valid(bad), false, bad)
  // Plain http is only for a server at home, and a public name must not pass for one by how it starts.
  for (const home of ['http://localhost:8096/{title}', 'http://127.0.0.1/', 'http://[::1]:32400/', 'http://nas.local/search?q={title}', 'http://10.0.0.5/', 'http://172.16.0.2:8096/', 'http://172.31.255.1/']) assert.ok(valid(home), home)
  for (const bad of ['http://10.example.com/', 'http://192.168.example.com/', 'http://localhost.example.com/', 'http://127.0.0.1.example.com/', 'http://nas.local.example.com/', 'http://172.15.0.1/', 'http://172.32.0.1/', 'http://172.16.example.com/']) assert.equal(valid(bad), false, bad)
  assert.equal(fill('https://e.com/s?q={title}&y={year}', 'M & Ms: "A" Film', 1931), 'https://e.com/s?q=M%20%26%20Ms%3A%20%22A%22%20Film&y=1931')
  assert.deepEqual(read('[{"name":"A","url":"https://a.example/{title}"},{"name":"B","url":"javascript:1"},{"name":5,"url":"https://c.example"}]'), [{ name: 'A', url: 'https://a.example/{title}' }])
  assert.deepEqual(read('{'), [])
})

test('a film whose picture sizes all fail is given up on instead of being switched between them for ever', () => {
  const sizes: [number, string][] = [[480, 'a'], [720, 'b']]
  const tried = new Set<number>()
  let at: number | null = 480
  let switches = 0
  while (at !== null && switches < 100) { tried.add(at); at = nextSize(sizes, tried); if (at !== null) switches++ }
  assert.equal(switches, 1)                                  // 480 fails, 720 is tried once, then the error is shown
  assert.equal(nextSize(sizes, new Set([480])), 720)
  assert.equal(nextSize(sizes, new Set()), 480)
  assert.equal(nextSize([], new Set()), null)
})
