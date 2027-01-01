import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { scryptSync } from 'node:crypto'
import { beforeEach, test } from 'node:test'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'matinee-accounts-'))
process.env.ACCOUNTS_DATA = dir
const api = await import('../lib/account-api.ts')
const store = await import('../lib/accounts.ts')
const { COST, hashPassword, outdated, samePassword } = await import('../lib/passwords.ts')
const { emailProblem, nextPlace, passwordProblem, tidyEmail, tidyName } = await import('../lib/account-rules.ts')
const { passKey, roomPass } = await import('../lib/room-pass.ts')
test.after(() => { store.closeAccounts(); fs.rmSync(dir, { recursive: true, force: true }) })
beforeEach(() => api.resetGates())

// Made up for these tests only.
const WORDS = 'correct horse battery'
const ROOMS_KEY = 'a-rooms-key-for-these-tests-only-0123456789'
type Handler = (request: Request) => Promise<Response> | Response
interface Browser { cookie: string; from: string }
const browser = (from = '203.0.113.1'): Browser => ({ cookie: '', from })
/** Sends a request like a page of the site would, and keeps the cookie it is given. */
async function send(b: Browser, handler: Handler, body?: unknown, o: { method?: string; headers?: Record<string, string>; https?: boolean } = {}): Promise<{ status: number; data: any; text: string; cookie: string | null; headers: Headers }> {
  const scheme = o.https ? 'https' : 'http'
  const r = await handler(new Request(`${scheme}://matinee.test/api/account`, { method: o.method ?? 'POST', ...(body === undefined ? {} : { body: JSON.stringify(body) }), headers: { host: 'matinee.test', origin: `${scheme}://matinee.test`, 'content-type': 'application/json', 'x-forwarded-for': b.from, ...(b.cookie ? { cookie: b.cookie } : {}), ...o.headers } }))
  const cookie = r.headers.get('set-cookie')
  if (cookie) b.cookie = cookie.split(';')[0]!.replace(/=$/, '=')
  const text = await r.text()
  return { status: r.status, data: JSON.parse(text), text, cookie, headers: r.headers }
}
const who = (b: Browser): ReturnType<typeof send> => send(b, api.whoami, undefined, { method: 'GET' })
let count = 0
async function join(name: string): Promise<{ b: Browser; email: string; id: string; token: string }> {
  const email = `${name.toLowerCase()}${++count}@example.test`
  const b = browser(`203.0.113.${10 + count}`)
  const r = await send(b, api.signUp, { name, email, password: WORDS })
  assert.equal(r.status, 201, r.text)
  return { b, email, id: r.data.account.id, token: b.cookie.split('=')[1]! }
}
const raw = <T>(run: (db: DatabaseSync) => T): T => { const db = new DatabaseSync(path.join(dir, 'accounts.db')); try { return run(db) } finally { db.close() } }

test('signing up signs the person in at once, and signing out and in again works', async () => {
  const { b, email } = await join('Ann')
  assert.deepEqual((await who(b)).data.account.name, 'Ann')
  const old = b.cookie
  assert.equal((await send(b, api.signOut, {})).status, 200)
  assert.equal((await who(b)).data.account, null); assert.equal((await who({ ...b, cookie: old })).data.account, null, 'the session is gone on the server too')
  const back = await send(b, api.signIn, { email: `  ${email.toUpperCase()} `, password: WORDS })
  assert.equal(back.status, 200); assert.equal((await who(b)).data.account.email, email)
})

test('what is typed is checked, and each refusal names its field', async () => {
  const b = browser()
  const good = { name: 'Ann', email: 'a@example.test', password: WORDS }
  for (const [change, field] of [[{ name: ' \u200b ' }, 'name'], [{ email: 'nobody' }, 'email'], [{ email: 'a b@c' }, 'email'], [{ email: 5 }, 'email'], [{ password: 'ninechars' }, 'password'], [{ password: null }, 'password'], [{ password: 'x'.repeat(1025) }, 'password']] as const) {
    const r = await send(b, api.signUp, { ...good, ...change }); assert.equal(r.status, 400, JSON.stringify(change).slice(0, 60)); assert.equal(r.data.field, field); assert.equal(r.cookie, null)
  }
  assert.equal(passwordProblem('tencharsxx'), '', 'ten characters are enough, whatever they are'); assert.match(passwordProblem('ninechars'), /at least 10/)
  assert.equal(tidyEmail('  Ann@Example.TEST '), 'ann@example.test'); assert.equal(tidyName('  Ann \n\u202e Lee '), 'Ann Lee'); assert.equal(emailProblem('ann@example.test'), '')
  assert.equal((await send(b, api.signUp, { ...good, name: 'x'.repeat(30_000) })).status, 413)
  assert.equal((await send(b, api.signUp, good, { headers: { 'content-type': 'text/plain' } })).status, 400, 'a form on another site cannot send JSON as text')
})

test('one address has one account, however it is written', async () => {
  const { email } = await join('Ben')
  const b = browser()
  const r = await send(b, api.signUp, { name: 'Other', email: ` ${email.toUpperCase()}`, password: WORDS })
  assert.equal(r.status, 409); assert.equal(r.data.field, 'email'); assert.equal(b.cookie, '')
  const both = await Promise.all([1, 2].map(() => send(browser(), api.signUp, { name: 'Twin', email: 'twin@example.test', password: WORDS })))
  assert.deepEqual(both.map((x) => x.status).sort(), [201, 409], 'two at the same moment make one account')
})

test('a password is stored only as a salted scrypt hash with its cost beside it, and is never sent back', async () => {
  const a = await join('Cat'); const b = await join('Dan')
  const rows = raw((db) => db.prepare('SELECT id, password FROM accounts').all()) as { id: string; password: string }[]
  const [one, two] = [a, b].map((x) => rows.find((r) => r.id === x.id)!.password)
  assert.match(one!, /^scrypt\$17\$8\$1\$[\w-]{22}\$[\w-]{43}$/); assert.notEqual(one, two, 'the same password has another hash in another account')
  const [, n, r, p, salt, key] = one!.split('$')
  assert.equal(scryptSync(WORDS, Buffer.from(salt!, 'base64url'), 32, { N: 2 ** Number(n), r: Number(r), p: Number(p), maxmem: 2 ** 30 }).toString('base64url'), key, 'it is plain scrypt and nothing of our own')
  assert.ok(!fs.readFileSync(path.join(dir, 'accounts.db')).includes(WORDS))
  for (const t of [(await who(a.b)).text, (await send(a.b, api.signIn, { email: a.email, password: WORDS })).text, (await send(a.b, api.changeName, { name: 'Cat' })).text]) assert.ok(!/scrypt|password/i.test(t), t)
  if (process.platform !== 'win32') { assert.equal(fs.statSync(path.join(dir, 'accounts.db')).mode & 0o077, 0, 'nobody else on the machine may read the file') }
})

test('a hash made at a lower cost still opens, and is made again at sign-in', async () => {
  const { b, id, email } = await join('Eve')
  const cheap = await hashPassword(WORDS, { ...COST, log2N: 12 })
  assert.ok(outdated(cheap)); assert.ok(await samePassword(WORDS, cheap)); assert.ok(!(await samePassword(`${WORDS}x`, cheap)))
  raw((db) => db.prepare('UPDATE accounts SET password = ? WHERE id = ?').run(cheap, id))
  assert.equal((await send(b, api.signIn, { email, password: WORDS })).status, 200)
  const now = raw((db) => db.prepare('SELECT password FROM accounts WHERE id = ?').get(id)) as { password: string }
  assert.ok(!outdated(now.password)); assert.equal((await send(b, api.signIn, { email, password: WORDS })).status, 200)
})

test('the cookie is out of reach of scripts and other sites, and only a hash of it is stored', async () => {
  const { b, email, token } = await join('Fay')
  const plain = await send(b, api.signIn, { email, password: WORDS })
  assert.match(plain.cookie!, /^matinee_session=[\w-]{43}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=2592000$/)
  assert.ok(Buffer.from(token, 'base64url').length >= 16)
  assert.match((await send(b, api.signIn, { email, password: WORDS }, { https: true })).cookie!, /; Secure$/)
  assert.match((await send(b, api.signIn, { email, password: WORDS }, { headers: { 'x-forwarded-proto': 'https' } })).cookie!, /; Secure$/, 'behind a proxy that speaks HTTPS')
  assert.ok(!fs.readFileSync(path.join(dir, 'accounts.db')).includes(b.cookie.split('=')[1]!))
  const kept = raw((db) => db.prepare('SELECT token FROM sessions').all()) as { token: string }[]
  for (const k of kept) { assert.match(k.token, /^[0-9a-f]{64}$/); assert.equal((await who({ ...b, cookie: `matinee_session=${k.token}` })).data.account, null, 'what is stored does not open anything') }
})

test('a session is replaced at sign-in, runs out after thirty days, and is renewed by visits', async () => {
  const { b, email, id } = await join('Gus')
  const first = b.cookie
  await send(b, api.signIn, { email, password: WORDS })
  assert.notEqual(b.cookie, first); assert.equal((await who({ ...b, cookie: first })).data.account, null)
  const token = b.cookie.split('=')[1]!
  const now = Date.now(); const day = 24 * 3600_000
  assert.equal(store.whose(token, now + 1000)!.renewed, false)
  assert.equal(store.whose(token, now + 20 * day)!.renewed, true); assert.ok(store.whose(token, now + 45 * day), 'a visit pushed the end back')
  assert.equal(store.whose(token, now + 45 * day + store.SESSION_MS + 1), null)
  for (const bad of [undefined, '', 'x', 5, "' OR 1=1 --", 'A'.repeat(43)]) assert.equal(store.whose(bad), null)
  const hash = store.byEmail(email)!.password
  assert.equal(store.startSession({ id, password: 'an older hash' }, null), null, 'a password changed in the meantime signs nobody in'); assert.ok(store.startSession({ id, password: hash }, null))
})

test('everything that changes something must come from a page of the site, and needs a session', async () => {
  const { b, id } = await join('Hal')
  const all: [string, Handler, unknown][] = [['sign up', api.signUp, { name: 'X', email: 'x@example.test', password: WORDS }], ['sign in', api.signIn, { email: 'x@example.test', password: WORDS }], ['sign out', api.signOut, { everywhere: true }], ['name', api.changeName, { name: 'Mallory' }], ['password', api.changePassword, { current: WORDS, password: 'another password' }], ['delete', api.removeAccount, { password: WORDS }], ['library', api.library, { account: id, ops: [{ do: 'like', film: 'Q1', on: true }] }], ['pass', api.pass, { room: 'ABC234' }]]
  for (const [what, handler, body] of all) for (const headers of [{ origin: 'http://evil.test' }, { origin: 'null' }, { 'sec-fetch-site': 'cross-site' }] as Record<string, string>[]) assert.equal((await send({ ...b }, handler, body, { headers })).status, 403, `${what} ${JSON.stringify(headers)}`)
  for (const [what, handler, body] of all.slice(3)) assert.equal((await send(browser(), handler, body)).status, 401, `${what} without a session`)
  const me = await who(b); assert.equal(me.data.account.name, 'Hal'); assert.deepEqual(me.data.library.liked, [])
  assert.equal(me.headers.get('cache-control'), 'no-store')
})

test('an unknown address and a wrong password get the same answer in about the same time', async () => {
  const { email } = await join('Ida')
  const time = async (address: string): Promise<[number, string, number]> => { api.resetGates(); const t = performance.now(); const r = await send(browser(), api.signIn, { email: address, password: 'not the password' }); return [r.status, r.text, performance.now() - t] }
  const known: number[] = []; const unknown: number[] = []
  for (let i = 0; i < 5; i++) {
    const a = await time(email); const b = await time('nobody@example.test')
    assert.deepEqual(a.slice(0, 2), b.slice(0, 2)); assert.equal(a[0], 401)
    known.push(a[2]); unknown.push(b[2])
  }
  const middle = (l: number[]): number => l.sort((a, b) => a - b)[2]!
  const ratio = middle(known) / middle(unknown)
  assert.ok(ratio > 0.5 && ratio < 2, `the two took ${middle(known)} and ${middle(unknown)} ms`)
})

test('wrong tries are slowed, a crowd of them at once is no way round it, and nobody else is shut out', async () => {
  const { email } = await join('Jan')
  const thief = browser('198.51.100.7')
  const many = await Promise.all(Array.from({ length: 12 }, (_, i) => send({ ...thief }, api.signIn, { email, password: `wrong guess ${i}` })))
  assert.equal(many.filter((r) => r.status === 401).length, 5); assert.equal(many.filter((r) => r.status === 429).length, 7)
  const late = await send(thief, api.signIn, { email, password: WORDS })
  assert.equal(late.status, 429, 'not even the right password is looked at while there is a wait'); assert.match(late.data.error, /^Too many tries\. Try again in \d+ seconds\.$/); assert.ok(Number(late.headers.get('retry-after')) <= 300)
  assert.equal((await send({ ...thief, from: '9.9.9.9, 198.51.100.7' }, api.signIn, { email, password: WORDS })).status, 429, 'an address written by the browser itself does not count')
  assert.equal((await send(browser('192.0.2.5'), api.signIn, { email, password: WORDS })).status, 200, 'the owner, somewhere else, is let in')
})

test('the counting itself: a window, one address over many accounts, and right tries taken back', () => {
  const g = api.gate(3, 60_000)
  assert.deepEqual([g.take('a', 0), g.take('a', 1000), g.take('a', 2000)], [0, 0, 0]); assert.equal(g.take('a', 3000), 57); assert.equal(g.take('b', 3000), 0)
  assert.equal(g.take('a', 60_001), 0, 'the wait ends'); g.undo('b'); g.forget('a'); assert.equal(g.take('a', 60_002), 0)
  for (let i = 0; i < 25_000; i++) g.take(`x${i}`, 60_003)
  assert.equal(g.take('new', 60_004), 0)
})

test('one address cannot try one password on account after account', async () => {
  const thief = browser('198.51.100.9')
  const tries = await Promise.all(Array.from({ length: 31 }, (_, i) => send({ ...thief }, api.signIn, { email: `someone${i}@example.test`, password: WORDS })))
  assert.equal(tries.filter((r) => r.status === 429).length, 1)
})

test('changing the password needs the current one and signs out every other device', async () => {
  const { b, email } = await join('Kim')
  const phone = browser('192.0.2.8'); await send(phone, api.signIn, { email, password: WORDS })
  assert.equal((await send(b, api.changePassword, { current: 'not the one', password: 'another password' })).data.field, 'current')
  assert.equal((await send(b, api.changePassword, { current: WORDS, password: 'short' })).data.field, 'password')
  assert.ok((await who(phone)).data.account)
  const before = b.cookie
  assert.equal((await send(b, api.changePassword, { current: WORDS, password: 'another password' })).status, 200)
  assert.equal((await who(phone)).data.account, null); assert.ok((await who(b)).data.account, 'this device stays signed in'); assert.equal((await who({ ...b, cookie: before })).data.account, null, 'with a new session')
  assert.equal((await send(phone, api.signIn, { email, password: WORDS })).status, 401); assert.equal((await send(phone, api.signIn, { email, password: 'another password' })).status, 200)
  for (let i = 0; i < 5; i++) await send(b, api.changePassword, { current: `guess ${i}`, password: 'another password' })
  assert.equal((await send(b, api.removeAccount, { password: 'another password' })).status, 429, 'the current password cannot be guessed from an open browser either')
})

test('signing out everywhere ends every session of this account and of no other', async () => {
  const a = await join('Lea'); const c = await join('Max')
  const phone = browser('192.0.2.9'); await send(phone, api.signIn, { email: a.email, password: WORDS })
  await send(a.b, api.signOut, { everywhere: true })
  assert.equal((await who(phone)).data.account, null); assert.equal((await who(c.b)).data.account.name, 'Max')
})

test('two accounts: neither can read, change, count or guess what belongs to the other', async () => {
  const a = await join('Ann'); const b = await join('Ben')
  const like = (film: string) => [{ do: 'like', film, on: true }, { do: 'progress', film, at: 5, seconds: 60, length: 3000 }, { do: 'newList', list: `list-${film}`, name: `About ${film}`, film }]
  assert.equal((await send(a.b, api.library, { account: a.id, ops: like('Q1') })).status, 200)
  assert.equal((await send(b.b, api.library, { account: b.id, ops: like('Q2') })).status, 200)
  // Naming the other account does not open it, whatever is asked for.
  const before = (await who(a.b)).data
  for (const ops of [[], like('Q9'), [{ do: 'forgetAll', at: 9e15 }], [{ do: 'dropList', list: 'list-Q1' }]]) { const r = await send(b.b, api.library, { account: a.id, ops }); assert.equal(r.status, 409); assert.ok(!r.text.includes('Q1')) }
  // And the number of a list of the other account, in an own change, finds nothing.
  for (const op of [{ do: 'dropList', list: 'list-Q1' }, { do: 'renameList', list: 'list-Q1', name: 'Mine now' }, { do: 'inList', list: 'list-Q1', film: 'Q9', on: true }]) { const r = await send(b.b, api.library, { account: b.id, ops: [op] }); assert.deepEqual(r.data, { ok: true }, 'the same answer as for a list that never was') }
  assert.deepEqual((await who(a.b)).data, before)
  const his = (await who(b.b)).data
  assert.deepEqual([his.library.liked, his.library.history.length, his.library.lists.length, his.account.id], [['Q2'], 1, 1, b.id]); assert.ok(!JSON.stringify(his).includes('Q1"'))
  for (const handler of [api.changeName, api.changePassword, api.removeAccount]) await send(b.b, handler, { id: a.id, account: a.id, email: a.email, name: 'Ben', current: WORDS, password: WORDS })
  assert.equal((await who(a.b)).data.account.name, 'Ann'); assert.equal((await who(b.b)).data.account, null, 'only his own account was deleted')
  assert.deepEqual((await who(a.b)).data.library, before.library)
})

test('deleting an account needs the password and takes everything with it', async () => {
  const { b, id, email } = await join('Ned')
  await send(b, api.library, { account: id, ops: [{ do: 'later', film: 'Q424242', on: true }] })
  const phone = browser('192.0.2.10'); await send(phone, api.signIn, { email, password: WORDS })
  assert.equal((await send(b, api.removeAccount, { password: 'not this one' })).data.field, 'current'); assert.ok((await who(b)).data.account)
  assert.equal((await send(b, api.removeAccount, { password: WORDS })).status, 200)
  assert.equal((await who(phone)).data.account, null)
  for (const table of ['sessions', 'libraries']) assert.equal((raw((db) => db.prepare(`SELECT count(*) AS n FROM ${table} WHERE account = ?`).get(id)) as { n: number }).n, 0, table)
  const file = fs.readFileSync(path.join(dir, 'accounts.db')); assert.ok(!file.includes(email) && !file.includes('Q424242'), 'not even the freed space remembers')
  assert.equal(store.changeLibrary(id, []), 'gone')
})

test('a library change is all or nothing, checked, and has an end', async () => {
  const { b, id } = await join('Ola')
  const ask = (ops: unknown): ReturnType<typeof send> => send(b, api.library, { account: id, ops })
  for (const bad of [undefined, 'x', [null], [{ do: 'like', film: 'Q1' }], [{ do: 'like', film: 'Q1', on: true }, { do: 'explode' }], [{ do: 'progress', film: 'Q1', at: 'x', seconds: 1, length: 1 }], [{ do: 'merge' }], Array(201).fill({ do: 'forget', film: 'Q1' })]) assert.equal((await ask(bad)).status, 400)
  assert.deepEqual((await who(b)).data.library.liked, [])
  const huge = { lists: Array.from({ length: 60 }, (_, i) => ({ id: `l${i}`, name: 'x', films: Array.from({ length: 2000 }, (_, k) => `Q${i}${k}00`) })) }
  const r = await ask([{ do: 'like', film: 'Q1', on: true }, { do: 'merge', library: huge }]); assert.equal(r.status, 413); assert.deepEqual((await who(b)).data.library.liked, [])
})

test('a place to go on to after signing in is always on this site', () => {
  for (const good of ['/room/ABC234', '/library?tab=later', '/']) assert.equal(nextPlace(good), good)
  for (const bad of ['//evil.test', '/\\evil.test', 'https://evil.test', 'javascript:alert(1)', '/\t/evil.test', '/a\\b', '', undefined, ['/x'], '/sign-in', '/sign-up?next=/x', '/api/account']) assert.equal(nextPlace(bad), '/library', String(bad))
})

test('a room pass carries the name of the account that asks, and cannot be had without a key', async () => {
  const { b } = await join('Pia')
  assert.equal((await send(b, api.pass, { room: 'ABC234' })).status, 404)
  process.env.ROOMS_KEY = ROOMS_KEY
  try {
    const { pass } = (await send(b, api.pass, { room: 'abc234', name: 'Somebody Else' })).data as { pass: string }
    const { room, name } = JSON.parse(Buffer.from(pass.split('.')[0]!, 'base64url').toString()) as { room: string; name: string }
    assert.deepEqual([room, name], ['ABC234', 'Pia']); assert.ok(!pass.includes(ROOMS_KEY))
    assert.equal((await send(b, api.pass, { room: '../admin' })).status, 400)
  } finally { delete process.env.ROOMS_KEY }
  assert.equal(passKey({ ROOMS_KEY: 'too short' }), null)
  // The room server's own tests expect exactly this pass.
  assert.equal(roomPass(ROOMS_KEY, 'ABC234', 'Ann', 1_000_000), 'eyJyb29tIjoiQUJDMjM0IiwibmFtZSI6IkFubiIsInVudGlsIjoxMTIwMDAwfQ.hwD7y306WVUQbgoNT0ojuXTCxNE3Yk_pV3r0w7F1aPw')
})

test('the one who runs the site can give an account a new password', async () => {
  const { b, email } = await join('Quy')
  const run = (address: string, input: string): ReturnType<typeof spawnSync> => spawnSync(process.execPath, [path.join(import.meta.dirname, '../scripts/password.ts'), address], { input, encoding: 'utf8', env: { ...process.env, ACCOUNTS_DATA: dir } })
  assert.notEqual(run('nobody@example.test', `${WORDS}\n`).status, 0); assert.notEqual(run(email, 'short\n').status, 0); assert.ok((await who(b)).data.account)
  const done = run(email, 'a brand new password\n')
  assert.equal(done.status, 0, String(done.stderr)); assert.ok(!`${done.stdout}${done.stderr}`.includes('brand new'))
  assert.equal((await who(b)).data.account, null); assert.equal((await send(b, api.signIn, { email, password: 'a brand new password' })).status, 200)
})
