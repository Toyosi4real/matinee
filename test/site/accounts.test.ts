/** The whole flow against the site as it is built and served, so that the routes and the pages are tested and not only what is behind them. Needs `npm run build` first. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { before, test } from 'node:test'

const root = path.join(import.meta.dirname, '../..')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'matinee-site-'))
const port = await new Promise<number>((done) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as net.AddressInfo; s.close(() => done(port)) }) })
const site = `http://127.0.0.1:${port}`
const server = spawn(process.execPath, [path.join(root, 'node_modules/next/dist/bin/next'), 'start', '--port', String(port), '--hostname', '127.0.0.1'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, ACCOUNTS_DATA: dir, NEXT_TELEMETRY_DISABLED: '1' } })
test.after(async () => { const ended = new Promise((done) => server.once('exit', done)); server.kill(); await ended; fs.rmSync(dir, { recursive: true, force: true }) })
before(async () => {
  for (let i = 0; i < 100; i++) { if (await fetch(`${site}/api/account`).then((r) => r.ok, () => false)) return; await new Promise((r) => setTimeout(r, 200)) }
  throw new Error('The site did not start. Was it built?')
})

// Made up for these tests only.
const WORDS = 'correct horse battery'
class Browser {
  cookie = ''
  async ask(place: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; to: string | null; text: string; json: () => any }> {
    const r = await fetch(`${site}${place}`, { method, redirect: 'manual', headers: { ...(method === 'GET' ? {} : { origin: site, 'content-type': 'application/json' }), ...(this.cookie ? { cookie: this.cookie } : {}), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
    const set = r.headers.get('set-cookie')
    if (set) this.cookie = set.split(';')[0]!
    const text = await r.text()
    return { status: r.status, to: r.headers.get('location'), text, json: () => JSON.parse(text) }
  }
}

test('sign up, land signed in, sign out, sign in, a wrong password, and two people who never see each other', async () => {
  const ann = new Browser(); const ben = new Browser()
  const made = await ann.ask('/api/account/sign-up', 'POST', { name: 'Ann', email: 'ann@example.test', password: WORDS })
  assert.equal(made.status, 201, made.text)
  assert.match((await ann.ask('/account')).text, /ann@example\.test/)
  const id = (await ann.ask('/api/account')).json().account.id as string
  assert.equal((await ann.ask('/api/account/library', 'POST', { account: id, ops: [{ do: 'like', film: 'Q151895', on: true }] })).status, 200)

  assert.equal((await ben.ask('/api/account/sign-up', 'POST', { name: 'Ben', email: 'ben@example.test', password: WORDS })).status, 201)
  const his = (await ben.ask('/api/account')).json()
  assert.deepEqual([his.account.name, his.library.liked], ['Ben', []])
  assert.equal((await ben.ask('/api/account/library', 'POST', { account: id, ops: [{ do: 'like', film: 'Q1', on: true }] })).status, 409)
  const page = (await ben.ask(`/account?id=${id}`)).text; assert.match(page, /ben@example\.test/); assert.ok(!page.includes('ann@example.test') && !/scrypt/.test(page))

  const old = ann.cookie
  assert.equal((await ann.ask('/api/account/sign-out', 'POST', {})).status, 200)
  ann.cookie = old; assert.equal((await ann.ask('/api/account')).json().account, null)
  const wrong = await ann.ask('/api/account/sign-in', 'POST', { email: 'ann@example.test', password: 'not the password' })
  const nobody = await ann.ask('/api/account/sign-in', 'POST', { email: 'nobody@example.test', password: 'not the password' })
  assert.deepEqual([wrong.status, wrong.text], [401, nobody.text]); assert.equal(nobody.status, 401)
  assert.equal((await ann.ask('/api/account/sign-in', 'POST', { email: 'ANN@example.test', password: WORDS })).status, 200)
  assert.deepEqual((await ann.ask('/api/account')).json().library.liked, ['Q151895'])
})

test('the account page needs an account, the sign-in page needs none, and neither leads off the site', async () => {
  const b = new Browser()
  const r = await b.ask('/account'); assert.equal(r.status, 307); assert.equal(r.to, '/sign-in?next=/account')
  for (const place of ['/sign-in', '/sign-up']) assert.equal((await b.ask(place)).status, 200)
  await b.ask('/api/account/sign-up', 'POST', { name: 'Cat', email: 'cat@example.test', password: WORDS })
  assert.equal((await b.ask('/sign-in?next=/room/ABC234')).to, '/room/ABC234'); assert.equal((await b.ask('/sign-in?next=//evil.test')).to, '/library')
})

test('the films stay open to everybody', async () => {
  for (const place of ['/browse', '/categories', '/search?q=nosferatu', '/film/Q151895', '/tonight', '/library', '/room']) assert.equal((await new Browser().ask(place)).status, 200, place)
})

test('every account route refuses another site, and refuses a stranger', async () => {
  const routes: [string, string][] = [['/api/account', 'PATCH'], ['/api/account', 'DELETE'], ['/api/account/password', 'POST'], ['/api/account/library', 'POST'], ['/api/account/room-pass', 'POST'], ['/api/account/sign-in', 'POST'], ['/api/account/sign-up', 'POST'], ['/api/account/sign-out', 'POST']]
  // A route that is added later has to be added here too.
  const there = fs.readdirSync(path.join(root, 'app/api/account'), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('route.ts')).map((f) => `/api/account/${path.dirname(f)}`.replace(/\/\.$/, ''))
  assert.deepEqual([...new Set(routes.map(([p]) => p))].sort(), there.sort())
  for (const [place, method] of routes) assert.equal((await new Browser().ask(place, method, {}, { origin: 'http://evil.test' })).status, 403, `${method} ${place}`)
  for (const [place, method] of routes.slice(0, 5)) assert.equal((await new Browser().ask(place, method, {})).status, 401, `${method} ${place}`)
})
