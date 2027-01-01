import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

/**
 * Passwords are kept only as a salted scrypt hash. The cost is written beside each hash, so it can be raised later:
 * older hashes still open, and are made again at the new cost the next time their owner signs in.
 */
export interface Cost { log2N: number; r: number; p: number }
export const COST: Cost = { log2N: 17, r: 8, p: 1 }
const LENGTH = 32

// One hash at this cost takes about 128 MB for a moment. Two at a time is plenty, and a crowd waits its turn instead of using up the memory.
const AT_ONCE = 2
const MOST_WAITING = 60
interface Line { busy: number; waiting: (() => void)[] }
const line = (): Line => ((globalThis as { matineeHashes?: Line }).matineeHashes ??= { busy: 0, waiting: [] })
export class Busy extends Error {}

async function derive(password: string, salt: Buffer, c: Cost): Promise<Buffer> {
  const l = line()
  if (l.busy >= AT_ONCE) {
    if (l.waiting.length >= MOST_WAITING) throw new Busy('Too many sign-ins at once')
    await new Promise<void>((go) => l.waiting.push(go)) // the place is handed over, so `busy` stays as it is
  } else l.busy++
  try {
    const N = 2 ** c.log2N
    return await new Promise((done, fail) => scrypt(password.normalize('NFKC'), salt, LENGTH, { N, r: c.r, p: c.p, maxmem: 256 * N * c.r }, (e, key) => (e ? fail(e) : done(key))))
  } finally { const next = l.waiting.shift(); if (next) next(); else l.busy-- }
}

const write = (c: Cost, salt: Buffer, key: Buffer): string => `scrypt$${c.log2N}$${c.r}$${c.p}$${salt.toString('base64url')}$${key.toString('base64url')}`
function read(stored: string): { cost: Cost; salt: Buffer; key: Buffer } | null {
  const m = /^scrypt\$(\d{1,2})\$(\d{1,2})\$(\d{1,2})\$([\w-]+)\$([\w-]+)$/.exec(stored)
  return m && { cost: { log2N: Number(m[1]), r: Number(m[2]), p: Number(m[3]) }, salt: Buffer.from(m[4]!, 'base64url'), key: Buffer.from(m[5]!, 'base64url') }
}

export async function hashPassword(password: string, cost = COST): Promise<string> {
  const salt = randomBytes(16)
  return write(cost, salt, await derive(password, salt, cost))
}

// For an address nobody has signed up with. The same work is done as for a real account, so the time taken does not tell the two apart.
const NOBODY = write(COST, Buffer.alloc(16, 7), Buffer.alloc(LENGTH))
/** True when this is the password. With no stored hash the answer is always no, after the same work. */
export async function samePassword(password: string, stored: string | null): Promise<boolean> {
  const kept = read(stored ?? NOBODY) ?? read(NOBODY)!
  const key = await derive(password, kept.salt, kept.cost)
  return timingSafeEqual(key, kept.key) && stored !== null
}
/** True when the hash was made at a lower cost than is used now. */
export function outdated(stored: string): boolean {
  const c = read(stored)?.cost
  return !c || c.log2N < COST.log2N || c.r < COST.r || c.p < COST.p
}
