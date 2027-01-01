/** Starts the website and the watch-together server, and stops both together. */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { parseEnv } from 'node:util'
import { newest } from '../lib/changed.ts'

const root = path.join(import.meta.dirname, '..')
const dev = process.argv[2] === 'dev'
const port = process.env.PORT ?? '4800'
const roomsPort = process.env.ROOMS_PORT ?? '4810'
const next = path.join(root, 'node_modules/next/dist/bin/next')
const children: ChildProcess[] = []
const stop = (code = 0): void => { for (const c of children) c.kill(); process.exit(code) }
process.on('SIGINT', () => stop()).on('SIGTERM', () => stop())

const run = (command: string, args: string[], env = {}, ended = (code: number | null): void => stop(code ?? 1)): void => {
  const child = spawn(command, args, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } })
  child.on('exit', ended)
  children.push(child)
}

let rooms = true
try {
  execFileSync('go', ['build', '-o', path.join(root, 'bin/rooms'), '.'], { cwd: path.join(root, 'rooms'), stdio: 'inherit' })
} catch {
  rooms = fs.existsSync(path.join(root, 'bin/rooms'))
  if (!rooms) console.warn('Watch together is off: it needs Go (https://go.dev/dl). Everything else works.')
}
// The control room lists and closes rooms, so the room server is given the owner's key too: from the environment, or from .env.local where the site reads it.
// Nothing else from that file is passed on.
const fromFile = (): string => { try { return parseEnv(fs.readFileSync(path.join(root, '.env.local'), 'utf8')).ADMIN_KEY ?? '' } catch { return '' } }
const adminKey = process.env.ADMIN_KEY ?? fromFile()
// With this key the site tells the room server the names of people who are signed in. It is made again at every start, and only the two servers have it.
const roomsKey = process.env.ROOMS_KEY ?? randomBytes(32).toString('hex')
if (rooms) run(path.join(root, 'bin/rooms'), ['-addr', `127.0.0.1:${roomsPort}`, '-origins', `http://localhost:${port},http://127.0.0.1:${port}`, '-echoes', path.join(root, '.echoes.json')], { ADMIN_KEY: adminKey, ROOMS_KEY: roomsKey },
  // Only watch together needs it, so the films stay up without it. Its own message above says why it stopped.
  () => console.warn(`Watch together has stopped. If port ${roomsPort} is taken, choose another with ROOMS_PORT. Everything else works.`))
const env = { NEXT_PUBLIC_ROOMS: rooms ? `http://localhost:${roomsPort}` : '', NEXT_TELEMETRY_DISABLED: '1' }
// The room server's address is built into the pages and their security policy. So a build is reused only when this script made it,
// for the same address: one made by `npm run build` or for another ROOMS_PORT would leave watch together switched off.
const made = (name: string): string | null => { try { return fs.readFileSync(path.join(root, '.next', name), 'utf8') } catch { return null } }
const mark = (): string => `${made('BUILD_ID')} ${env.NEXT_PUBLIC_ROOMS}`
// What the control room saves while the site runs is read as it changes, and is not part of a build.
// A build older than the code, the catalogue or the settings would show the site as it was before they were changed.
const sources = ['app', 'components', 'lib', 'styles', 'tmdb', 'public', 'data/films.json', 'data/tree.json', 'data/scenes.json', 'next.config.mjs', 'package-lock.json', '.env.local', '.env'].map((name) => path.join(root, name))
const stale = (): boolean => newest(sources) > (fs.statSync(path.join(root, '.next/built-for'), { throwIfNoEntry: false })?.mtimeMs ?? 0)
if (!dev && (made('BUILD_ID') === null || made('built-for') !== mark() || stale())) {
  try {
    execFileSync(process.execPath, [next, 'build'], { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } })
  } catch { console.error('The website could not be built, so it was not started. The reason is above.'); stop(1) }
  fs.writeFileSync(path.join(root, '.next/built-for'), mark())
}
// ROOMS_URL tells the running site where the room server is, even when the pages were built for another address.
run(process.execPath, [next, dev ? 'dev' : 'start', '--port', port, '--hostname', '127.0.0.1'], { ...env, ROOMS_URL: env.NEXT_PUBLIC_ROOMS, ROOMS_KEY: roomsKey })
