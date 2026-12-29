import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'matinee-admin-'))
process.env.ADMIN_DATA = dir
test.after(() => fs.rmSync(dir, { recursive: true, force: true }))

const { activity, KEPT, record } = await import('../lib/activity.ts')
const { addressOf, adminKey, bodyOf, COOKIE, endSession, keyState, limiter, MIN_KEY, refuse, sameKey, sameOrigin, SESSION_MS, sessionCookie, sessionEnds, startSession, validSession } = await import('../lib/admin-auth.ts')
const { health, issuesOf, ISSUES } = await import('../lib/health.ts')
const { isRoomCode, parseRooms, roomsToken, roomsUrl } = await import('../lib/rooms-admin.ts')
type Film = import('../lib/film.ts').Film

// Made up for these tests only. It is never the key of a real server.
const KEY = 'a-test-key-that-is-long-enough'
const from = (headers: Record<string, string> = {}, method = 'GET'): Request => new Request('http://matinee.test/api/admin/curation', { method, headers: { host: 'matinee.test', ...headers } })
const own = { origin: 'http://matinee.test' }
const withKey = <T>(key: string | undefined, run: () => T): T => {
  const before = process.env.ADMIN_KEY
  if (key === undefined) delete process.env.ADMIN_KEY; else process.env.ADMIN_KEY = key
  try { return run() } finally { if (before === undefined) delete process.env.ADMIN_KEY; else process.env.ADMIN_KEY = before }
}

test('without a long enough key there is no admin area', async () => {
  assert.equal(keyState({}), 'missing'); assert.equal(keyState({ ADMIN_KEY: '   ' }), 'missing'); assert.equal(adminKey({}), null)
  assert.equal(keyState({ ADMIN_KEY: 'x'.repeat(MIN_KEY - 1) }), 'short'); assert.equal(adminKey({ ADMIN_KEY: 'x'.repeat(MIN_KEY - 1) }), null)
  assert.equal(keyState({ ADMIN_KEY: ` ${KEY}\n` }), 'ready'); assert.equal(adminKey({ ADMIN_KEY: ` ${KEY}\n` }), KEY)
  for (const key of [undefined, '', 'short-key']) {
    // Even a request that would otherwise be let in finds nothing there.
    const cookie = `${COOKIE}=${startSession(KEY)}`
    for (const o of [{}, { change: true }, { open: true, change: true }]) {
      const no = withKey(key, () => refuse(from({ ...own, cookie }, 'POST'), o))
      assert.equal(no?.status, 404); assert.match(((await no!.json()) as { error: string }).error, /switched off/)
    }
  }
})

test('the key is compared whole, whatever is sent in its place', () => {
  assert.ok(sameKey(KEY, KEY)); assert.ok(sameKey(` ${KEY} `, KEY))
  for (const wrong of [KEY.slice(0, -1), `${KEY}x`, KEY.toUpperCase(), '', undefined, null, 7, [KEY], { key: KEY }, 'x'.repeat(5000)]) assert.equal(sameKey(wrong, KEY), false)
})

test('a session is signed, runs out, cannot be altered, and ends at sign-out', () => {
  const now = 1_800_000_000_000
  const token = startSession(KEY, now)
  assert.equal(sessionEnds(KEY, token, now), now + SESSION_MS); assert.ok(validSession(KEY, token, now + SESSION_MS - 1))
  assert.equal(validSession(KEY, token, now + SESSION_MS), false, 'it runs out')
  assert.equal(validSession('another-key-of-the-same-size!!', token, now), false, 'a new key ends every session')
  const [v, ends, name, sign] = token.split('.') as [string, string, string, string]
  const later = (now + 10 * SESSION_MS).toString(36)
  for (const forged of [`${v}.${later}.${name}.${sign}`, `${v}.${ends}.${name}x.${sign}`, `${v}.${ends}.${name}.${sign.slice(0, -2)}`, `${v}.${ends}.${name}`, `${v}.${ends}.${name}.`, `v2.${ends}.${name}.${sign}`, '', 'x', undefined, 5, 'a.b.c.d', 'x'.repeat(500)]) assert.equal(validSession(KEY, forged, now), false, String(forged))
  assert.notEqual(startSession(KEY, now), token, 'no two sessions are alike')
  const other = startSession(KEY, now)
  endSession(KEY, token, now)
  assert.equal(validSession(KEY, token, now), false); assert.ok(validSession(KEY, other, now), 'signing out ends that session only')
})

test('the cookie cannot be read by scripts or sent by another site', () => {
  const plain = sessionCookie(from(), 'TOKEN')
  assert.match(plain, new RegExp(`^${COOKIE}=TOKEN; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MS / 1000}$`))
  assert.match(sessionCookie(from({ 'x-forwarded-proto': 'https' }), 'TOKEN'), /; Secure$/)
  assert.match(sessionCookie(from(), ''), /Max-Age=0/)
})

test('a change must come from a page of the site itself', () => {
  assert.ok(sameOrigin(from(own))); assert.ok(sameOrigin(from({ ...own, 'sec-fetch-site': 'same-origin' })))
  assert.ok(sameOrigin(from({ host: '127.0.0.1:4873', 'x-forwarded-host': 'films.example', origin: 'https://films.example' })), 'behind a proxy the public name counts')
  const strangers: Record<string, string>[] = [{}, { origin: 'null' }, { origin: 'http://evil.test' }, { origin: 'http://matinee.test.evil.test' }, { origin: 'http://matinee.test:81' }, { origin: 'not an address' }, { origin: 'file://matinee.test' }, { ...own, 'sec-fetch-site': 'cross-site' }, { ...own, 'sec-fetch-site': 'same-site' }]
  for (const bad of strangers) assert.equal(sameOrigin(from(bad)), false, JSON.stringify(bad))
})

test('every admin route is closed without a session, and changes need the right origin as well', async () => {
  await withKey(KEY, async () => {
    const cookie = `${COOKIE}=${startSession(KEY)}`
    assert.equal(refuse(from())?.status, 401); assert.equal(refuse(from({ cookie: `${COOKIE}=forged.x.y.z` }))?.status, 401)
    assert.equal(refuse(from({ cookie: `other=1; ${cookie}; more=2` })), null, 'reading needs only the session')
    assert.equal(refuse(from({ cookie }, 'POST'), { change: true })?.status, 403, 'a change with a session but no origin is refused')
    assert.equal(refuse(from({ cookie, origin: 'http://evil.test' }, 'POST'), { change: true })?.status, 403)
    assert.equal(refuse(from(own, 'POST'), { change: true })?.status, 401, 'and so is one with the origin but no session')
    assert.equal(refuse(from({ ...own, cookie }, 'POST'), { change: true }), null)
    assert.equal(refuse(from(own, 'POST'), { change: true, open: true }), null, 'the sign-in form itself is open, to this site only')
    assert.equal(refuse(from({ origin: 'http://evil.test' }, 'POST'), { change: true, open: true })?.status, 403)
    const no = refuse(from())!
    assert.equal(no.headers.get('cache-control'), 'no-store'); assert.deepEqual(await no.json(), { error: 'Sign in first.' })
  })
})

test('wrong tries are counted, and after too many there is a wait', () => {
  const l = limiter(3, 60_000)
  assert.equal(l.wait('a', 0), 0)
  l.miss('a', 1000); l.miss('a', 2000); assert.equal(l.wait('a', 2500), 0)
  l.miss('a', 3000); assert.equal(l.wait('a', 3000), 58); assert.equal(l.wait('b', 3000), 0, 'another address is not held up')
  l.miss('a', 4000) // trying again while waiting does not shorten the wait
  assert.ok(l.wait('a', 30_000) > 0); assert.equal(l.wait('a', 64_001), 0, 'the wait ends')
  l.miss('c', 0); l.miss('c', 1); l.miss('c', 2); l.forget('c'); assert.equal(l.wait('c', 3), 0)
  assert.equal(addressOf(from({ 'x-forwarded-for': '203.0.113.9, 10.0.0.1' })), '203.0.113.9'); assert.equal(addressOf(from()), 'unknown')
})

test('only a small piece of JSON that says it is JSON is read', async () => {
  const post = (body: string, type = 'application/json'): Request => new Request('http://matinee.test/x', { method: 'POST', body, headers: { 'content-type': type } })
  assert.deepEqual(await bodyOf(post('{"do":"hide"}')), { do: 'hide' })
  assert.equal(await bodyOf(post('{"do":"hide"}', 'text/plain')), null, 'a form on another site cannot send JSON as text')
  assert.equal(await bodyOf(post('{')), null); assert.equal(await bodyOf(post(JSON.stringify({ x: 'y'.repeat(30_000) }))), null)
})

test('the activity log keeps the newest entries first and never grows without end', () => {
  assert.deepEqual(activity(), [])
  record('access', 'Signed in', 10); record('film', ' Hid “M”:\n  broken ', 20)
  assert.deepEqual(activity(), [{ at: 20, kind: 'film', what: 'Hid “M”: broken' }, { at: 10, kind: 'access', what: 'Signed in' }])
  assert.equal(activity(1).length, 1)
  fs.writeFileSync(path.join(dir, 'activity.json'), JSON.stringify([{ at: 1, kind: 'film', what: 'kept' }, { at: 'x', kind: 'film', what: 'no time' }, { at: 2, kind: 'nonsense', what: 'no kind' }, null]))
  assert.deepEqual(activity().map((e) => e.what), ['kept'])
  fs.writeFileSync(path.join(dir, 'activity.json'), JSON.stringify(Array.from({ length: KEPT + 40 }, (_, i) => ({ at: i, kind: 'home', what: `entry ${i}` }))))
  record('room', 'newest', 9999)
  assert.equal(activity().length, KEPT); assert.equal(activity()[0]!.what, 'newest')
  fs.writeFileSync(path.join(dir, 'activity.json'), 'not json'); assert.deepEqual(activity(), [])
})

test('catalogue health counts what the catalogue holds and what is missing', () => {
  const films = JSON.parse(fs.readFileSync(new URL('../data/films.json', import.meta.url), 'utf8')) as Film[]
  const h = health(films)
  assert.equal(h.total, films.length)
  assert.equal(h.decades.reduce((n, d) => n + d[1], 0), films.length, 'every film is in exactly one decade')
  assert.deepEqual(h.decades.map((d) => d[0]), [...h.decades.map((d) => d[0])].sort()); assert.match(h.decades[0]![0], /^\d{4}s$/)
  assert.equal(h.genres.find((g) => g[0] === 'No genre')![1], films.filter((f) => f.genres.length === 0).length)
  assert.equal(h.languages.find((l) => l[0] === 'Silent')![1], films.filter((f) => f.silent).length)
  assert.equal(h.issues.find((i) => i.id === 'poster')!.films, films.filter((f) => !f.art).length)
  assert.equal(h.healthy, films.filter((f) => issuesOf(f).length === 0).length); assert.ok(h.healthy > 0 && h.healthy < films.length)
  const whole = films.find((f) => issuesOf(f).length === 0)!
  assert.deepEqual(issuesOf({ ...whole, art: null, summary: 'Short.', minutes: 0, genres: [], directors: [], languages: [], silent: false, countries: [], video: { ...whole.video, height: 240 } }), ISSUES.map((i) => i.id))
  assert.deepEqual(issuesOf({ ...whole, languages: [], silent: true }), [], 'a silent film needs no language')
  assert.deepEqual(issuesOf({ ...whole, minutes: whole.minutes * 3 }), ['runtime'], 'a running time far from the video’s own length is a mistake')
})

test('the control room and the room server agree on the token, and the list of rooms is read with care', () => {
  // The room server's own tests expect exactly this token for this key.
  assert.equal(roomsToken(KEY), 'b6cf6e5f980842239fd4d67822808d9a9147a1d1a43cf08d80a02e46721377fa'); assert.equal(roomsToken(` ${KEY}\n`), roomsToken(KEY))
  assert.notEqual(roomsToken(`${KEY}x`), roomsToken(KEY)); assert.ok(!roomsToken(KEY).includes(KEY))
  assert.equal(roomsUrl({}), ''); assert.equal(roomsUrl({ NEXT_PUBLIC_ROOMS: 'http://localhost:4810/' }), 'http://localhost:4810'); assert.equal(roomsUrl({ ROOMS_URL: 'http://localhost:9', NEXT_PUBLIC_ROOMS: 'http://localhost:4810' }), 'http://localhost:9')
  assert.ok(isRoomCode('ABC234') && isRoomCode('abc234')); for (const bad of ['', 'ABC23', 'ABC2345', '../x23', 'ABC 23', 7, null]) assert.equal(isRoomCode(bad), false)
  const read = parseRooms({ most: 500, rooms: [{ code: 'ABC234', film: 'Q7', people: ['Ann', 5, 'Ben'], playing: true, holding: false, position: 12.5, opened: 99, empty: 0 }, { code: '../../x', film: 'Q7' }, { code: 'ABC235', film: '<script>' }, null, 'x'] })
  assert.deepEqual(read, { most: 500, rooms: [{ code: 'ABC234', film: 'Q7', people: ['Ann', 'Ben'], playing: true, holding: false, position: 12.5, opened: 99, empty: 0 }] })
  for (const bad of [null, 'x', [], { rooms: 'many' }]) assert.deepEqual(parseRooms(bad), { rooms: [], most: 0 })
})
