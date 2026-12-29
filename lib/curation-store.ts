import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { empty, parseCuration, type Curation } from './curation.ts'

/**
 * The owner's decisions are kept in one small file on the server, outside git. It is read again whenever it has changed on disk,
 * so every part of the running site sees a change at once, and written whole to a new file that then takes the old one's place,
 * so a crash in the middle can never leave half a file behind.
 */
export const adminDir = (): string => process.env.ADMIN_DATA?.trim() || path.join(process.cwd(), 'data', 'admin')
const file = (): string => path.join(adminDir(), 'curation.json')

/** Writes a file so that readers see either the old contents or the new, never a mixture. */
export function writeWhole(target: string, text: string): void {
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 })
  const draft = `${target}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`
  try {
    const handle = fs.openSync(draft, 'wx', 0o600)
    try { fs.writeFileSync(handle, text); fs.fsyncSync(handle) } finally { fs.closeSync(handle) }
    fs.renameSync(draft, target)
  } catch (e) {
    fs.rmSync(draft, { force: true })
    throw e
  }
}

interface Held { stamp: string; value: Curation; problem: string }
let held: Held | undefined
const stampOf = (name: string): string => { try { const s = fs.statSync(name); return `${name}:${s.ino}:${s.mtimeMs}:${s.size}` } catch { return `${name}:none` } }

function read(): Held {
  const name = file()
  const stamp = stampOf(name)
  if (held?.stamp === stamp) return held
  let text: string | null = null
  try { text = fs.readFileSync(name, 'utf8') } catch { /* no file yet: nothing has been decided */ }
  let value = empty()
  let problem = ''
  if (text !== null) {
    try { value = parseCuration(JSON.parse(text)) } catch { problem = 'The curation file could not be read, so nothing is hidden or featured. It is kept aside the next time something is saved.' }
  }
  return (held = { stamp, value, problem })
}

/** What is decided right now. The same object is returned until the file changes, so it can be used to tell when to work things out again. */
export const curation = (): Curation => read().value
/** Empty when the file is fine or absent. */
export const curationProblem = (): string => read().problem

export function saveCuration(next: Curation): Curation {
  const name = file()
  // A file that could not be understood is kept, in case its owner wants to mend it by hand.
  if (read().problem) { try { fs.copyFileSync(name, path.join(adminDir(), `curation.unreadable-${Date.now()}.json`)) } catch { /* it has gone already */ } }
  const value = parseCuration(next)
  writeWhole(name, `${JSON.stringify({ version: 1, ...value }, null, 2)}\n`)
  held = { stamp: stampOf(name), value, problem: '' }
  return value
}
