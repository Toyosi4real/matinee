import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

/**
 * Who may use the admin area. It has nothing to do with the accounts people make on the site: the owner sets ADMIN_KEY on the server and signs in with it.
 * Without a key of at least sixteen characters the admin area does not exist at all.
 * Signing in gives the browser a signed cookie that scripts cannot read and other websites cannot send.
 */
export const COOKIE = 'matinee_admin'
export const MIN_KEY = 16
export const SESSION_MS = 12 * 3600 * 1000

type Env = Record<string, string | undefined>
export type KeyState = 'ready' | 'missing' | 'short'
export const keyState = (env: Env = process.env): KeyState => { const k = (env.ADMIN_KEY ?? '').trim(); return k.length >= MIN_KEY ? 'ready' : k ? 'short' : 'missing' }
export const adminKey = (env: Env = process.env): string | null => (keyState(env) === 'ready' ? env.ADMIN_KEY!.trim() : null)

const mac = (key: string | Buffer, text: string): Buffer => createHmac('sha256', key).update(text).digest()

/** Compares what was typed with the key in the same time whatever they are: both are hashed first, so not even the length shows. */
export function sameKey(given: unknown, key: string): boolean {
  if (typeof given !== 'string' || given.length > 1024) return false
  const salt = randomBytes(32)
  return timingSafeEqual(mac(salt, given.trim()), mac(salt, key))
}

// Sessions that were signed out before their time. Kept on globalThis so every part of the server shares one list.
interface Shared { ended: Map<string, number>; perAddress: Limiter; everyone: Limiter }
const shared = (): Shared => ((globalThis as { matineeAdmin?: Shared }).matineeAdmin ??= { ended: new Map(), perAddress: limiter(5, 15 * 60_000), everyone: limiter(40, 15 * 60_000) })

/** A session is its end time and a random name, signed with a secret made from the key. Changing the key ends every session. */
const secret = (key: string): Buffer => mac(key, 'matinee admin session')
export function startSession(key: string, now = Date.now()): string {
  const body = `v1.${(now + SESSION_MS).toString(36)}.${randomBytes(12).toString('base64url')}`
  return `${body}.${mac(secret(key), body).toString('base64url')}`
}
export function sessionEnds(key: string, token: unknown, now = Date.now()): number | null {
  if (typeof token !== 'string' || token.length > 200) return null
  const parts = token.split('.')
  if (parts.length !== 4 || parts[0] !== 'v1') return null
  const body = parts.slice(0, 3).join('.')
  const signed = Buffer.from(parts[3]!, 'base64url')
  const right = mac(secret(key), body)
  if (signed.length !== right.length || !timingSafeEqual(signed, right)) return null
  const ends = parseInt(parts[1]!, 36)
  if (!Number.isFinite(ends) || ends <= now || ends > now + SESSION_MS || shared().ended.has(parts[2]!)) return null
  return ends
}
export const validSession = (key: string, token: unknown, now = Date.now()): boolean => sessionEnds(key, token, now) !== null
export function endSession(key: string, token: unknown, now = Date.now()): void {
  const ends = sessionEnds(key, token, now)
  const { ended } = shared()
  for (const [name, until] of ended) if (until <= now) ended.delete(name)
  if (ends !== null) ended.set((token as string).split('.')[2]!, ends)
}

/** Counts wrong tries. After `most` of them inside `windowMs`, the answer is how many seconds to wait. */
export interface Limiter { wait: (who: string, now?: number) => number; miss: (who: string, now?: number) => void; forget: (who: string) => void }
export function limiter(most: number, windowMs: number): Limiter {
  const misses = new Map<string, number[]>()
  const recent = (who: string, now: number): number[] => (misses.get(who) ?? []).filter((t) => t > now - windowMs)
  return {
    wait: (who, now = Date.now()) => { const r = recent(who, now); return r.length >= most ? Math.max(1, Math.ceil((r[r.length - most]! + windowMs - now) / 1000)) : 0 },
    miss: (who, now = Date.now()) => {
      // Somebody inventing addresses must not be able to fill the memory.
      if (misses.size > 5000) for (const [k, v] of misses) if (!v.some((t) => t > now - windowMs)) misses.delete(k)
      if (misses.size <= 5000 || misses.has(who)) misses.set(who, [...recent(who, now), now].slice(-most))
    },
    forget: (who) => { misses.delete(who) },
  }
}
export const signInLimits = (): { perAddress: Limiter; everyone: Limiter } => shared()
/** The address a request came from, as far as the server can tell. It can be invented, which is why there is a second limit for everybody together. */
export const addressOf = (request: Request): string => (request.headers.get('x-forwarded-for') ?? '').split(',')[0]!.trim().slice(0, 64) || 'unknown'

/** True when the request was made by a page of this very site. A browser says where a request comes from, and another site cannot fake it. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  const site = request.headers.get('sec-fetch-site')
  if (!origin || (site && site !== 'same-origin')) return false
  let from: URL
  try { from = new URL(origin) } catch { return false }
  const hosts = [request.headers.get('host'), request.headers.get('x-forwarded-host')].flatMap((h) => (h ? h.split(',') : [])).map((h) => h.trim().toLowerCase())
  return /^https?:$/.test(from.protocol) && hosts.includes(from.host.toLowerCase())
}

export const cookieNamed = (request: Request, name: string): string | undefined => (request.headers.get('cookie') ?? '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1)
const cookieOf = (request: Request): string | undefined => cookieNamed(request, COOKIE)
/** True when the browser reached the site over HTTPS, as far as the server can tell. */
export const secure = (request: Request): boolean => (request.headers.get('x-forwarded-proto') ?? new URL(request.url).protocol).startsWith('https')
export const sessionCookie = (request: Request, token: string): string => `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? SESSION_MS / 1000 : 0}${secure(request) ? '; Secure' : ''}`
export const sessionOf = (request: Request): string | undefined => cookieOf(request)

/** Every answer from the admin area: never stored by a browser or anything in between. */
export const answer = (data: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', ...headers } })

/**
 * The door every admin route goes through first. It answers with a refusal, or with nothing when the request may go on.
 * `change` is for anything that alters something: it must also come from a page of this site.
 */
export function refuse(request: Request, o: { change?: boolean; open?: boolean } = {}, now = Date.now()): Response | null {
  const key = adminKey()
  if (!key) return answer({ error: 'The admin area is switched off.' }, 404)
  if (o.change && !sameOrigin(request)) return answer({ error: 'This request did not come from the admin panel.' }, 403)
  if (!o.open && !validSession(key, cookieOf(request), now)) return answer({ error: 'Sign in first.' }, 401)
  return null
}

/** The body of a request, when it is a small piece of JSON and says so. Anything else is null. */
export async function bodyOf(request: Request): Promise<unknown> {
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return null
  try {
    const text = await request.text()
    return text.length > 20_000 ? null : (JSON.parse(text) as unknown)
  } catch { return null }
}
