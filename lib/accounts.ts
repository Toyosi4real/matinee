import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Account } from './account-rules.ts'
import { apply, EMPTY, parse, type Op, type Saved } from './library.ts'

/**
 * The accounts, who is signed in, and each account's library: one SQLite file on the server, outside git.
 * Everything that belongs to a person is found through the account that is signed in and never through a number the browser names.
 */
export const accountsDir = (): string => process.env.ACCOUNTS_DATA?.trim() || path.join(process.cwd(), 'data', 'accounts')
export const SESSION_MS = 30 * 24 * 3600 * 1000
/** A visit this long after the last one pushes the end of the session back again. */
const RENEW_MS = 24 * 3600 * 1000
export const MOST_LIBRARY = 1_000_000
const VERSION = 1

const hold = globalThis as { matineeAccounts?: { file: string; db: DatabaseSync } }
function open(): DatabaseSync {
  const file = path.join(accountsDir(), 'accounts.db')
  if (hold.matineeAccounts?.file === file) return hold.matineeAccounts.db
  closeAccounts()
  fs.mkdirSync(accountsDir(), { recursive: true, mode: 0o700 })
  // Made here first, so that it is never readable by anybody else on the machine, not even for a moment.
  fs.closeSync(fs.openSync(file, 'a', 0o600))
  const db = new DatabaseSync(file)
  try {
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON')
    whole(db, () => {
      const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number }
      if (version > VERSION) throw new Error('The accounts were written by a newer version of Matinee')
      if (version < 1) db.exec(`
        CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password TEXT NOT NULL, created INTEGER NOT NULL) STRICT;
        CREATE TABLE sessions (token TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE, expires INTEGER NOT NULL) STRICT;
        CREATE INDEX sessions_account ON sessions (account);
        CREATE TABLE libraries (account TEXT PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE, library TEXT NOT NULL) STRICT;
        PRAGMA user_version = ${VERSION};`)
    })
  } catch (e) { db.close(); throw e }
  hold.matineeAccounts = { file, db }
  return db
}
export function closeAccounts(): void { hold.matineeAccounts?.db.close(); hold.matineeAccounts = undefined }

/** All of it happens, or none of it. */
function whole<T>(db: DatabaseSync, run: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try { const done = run(); db.exec('COMMIT'); return done } catch (e) { db.exec('ROLLBACK'); throw e }
}

export interface Stored extends Account { password: string }
const COLUMNS = 'accounts.id, accounts.name, accounts.email, accounts.password'
export const byEmail = (email: string): Stored | null => (open().prepare(`SELECT ${COLUMNS} FROM accounts WHERE email = ?`).get(email) as Stored | undefined) ?? null

/** Makes an account, or answers null when the address has one already. */
export function createAccount(o: { name: string; email: string; password: string }, now = Date.now()): Account | null {
  const id = randomBytes(16).toString('hex')
  const made = open().prepare('INSERT INTO accounts (id, email, name, password, created) VALUES (?, ?, ?, ?, ?) ON CONFLICT (email) DO NOTHING').run(id, o.email, o.name, o.password, now)
  return made.changes === 1 ? { id, name: o.name, email: o.email } : null
}

// The browser holds the token and the server only its hash: somebody who reads the file cannot use it to sign in.
const mark = (token: string): string => createHash('sha256').update(token).digest('hex')
const isToken = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{43}$/.test(v)

/**
 * Signs an account in. `password` is the hash that was just checked: if it has been changed in the meantime, nobody is signed in.
 * The session this browser had before, if any, ends.
 */
export function startSession(account: { id: string; password: string }, before: unknown, now = Date.now()): string | null {
  const db = open()
  return whole(db, () => {
    db.prepare('DELETE FROM sessions WHERE expires <= ?').run(now)
    if (isToken(before)) db.prepare('DELETE FROM sessions WHERE token = ?').run(mark(before))
    if (!db.prepare('SELECT 1 FROM accounts WHERE id = ? AND password = ?').get(account.id, account.password)) return null
    const token = randomBytes(32).toString('base64url')
    db.prepare('INSERT INTO sessions (token, account, expires) VALUES (?, ?, ?)').run(mark(token), account.id, now + SESSION_MS)
    return token
  })
}
/** Whose session this is. `renewed` is true when its end was pushed back, and the browser has to be told. */
export function whose(token: unknown, now = Date.now()): { account: Stored; renewed: boolean } | null {
  if (!isToken(token)) return null
  const db = open()
  const row = db.prepare(`SELECT ${COLUMNS}, sessions.expires FROM sessions JOIN accounts ON accounts.id = sessions.account WHERE sessions.token = ? AND sessions.expires > ?`).get(mark(token), now) as (Stored & { expires: number }) | undefined
  if (!row) return null
  const { expires, ...account } = row
  const renewed = expires - now < SESSION_MS - RENEW_MS
  if (renewed) db.prepare('UPDATE sessions SET expires = ? WHERE token = ?').run(now + SESSION_MS, mark(token))
  return { account, renewed }
}
export function endSession(token: unknown): void { if (isToken(token)) open().prepare('DELETE FROM sessions WHERE token = ?').run(mark(token)) }
export function endAllSessions(account: string): void { open().prepare('DELETE FROM sessions WHERE account = ?').run(account) }

export function rename(account: string, name: string): void { open().prepare('UPDATE accounts SET name = ? WHERE id = ?').run(name, account) }
/** Puts a new hash in the place of the one that was checked. False when that one is not there any more. `end` signs the account out everywhere. */
export function setPassword(account: string, was: string, password: string, end: boolean): boolean {
  const db = open()
  return whole(db, () => {
    if (db.prepare('UPDATE accounts SET password = ? WHERE id = ? AND password = ?').run(password, account, was).changes !== 1) return false
    if (end) db.prepare('DELETE FROM sessions WHERE account = ?').run(account)
    return true
  })
}
/** Deletes an account. Its library and its sessions go with it. False when the password that was checked is not its password any more. */
export const deleteAccount = (account: string, was: string): boolean => open().prepare('DELETE FROM accounts WHERE id = ? AND password = ?').run(account, was).changes === 1

const read = (db: DatabaseSync, account: string): Saved => { const row = db.prepare('SELECT library FROM libraries WHERE account = ?').get(account) as { library: string } | undefined; return row ? parse(row.library) : EMPTY }
export const libraryOf = (account: string): Saved => read(open(), account)
/** Makes changes to one account's library, all or none. */
export function changeLibrary(account: string, ops: Op[]): 'done' | 'full' | 'gone' {
  const db = open()
  return whole(db, () => {
    if (!db.prepare('SELECT 1 FROM accounts WHERE id = ?').get(account)) return 'gone'
    const text = JSON.stringify(ops.reduce(apply, read(db, account)))
    if (text.length > MOST_LIBRARY) return 'full'
    db.prepare('INSERT INTO libraries (account, library) VALUES (?, ?) ON CONFLICT (account) DO UPDATE SET library = excluded.library').run(account, text)
    return 'done'
  })
}
