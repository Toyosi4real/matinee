import { emailProblem, nameProblem, passwordProblem, tidyEmail, tidyName, type Account, type Field } from './account-rules.ts'
import { byEmail, changeLibrary, createAccount, deleteAccount, endAllSessions, endSession, libraryOf, MOST_LIBRARY, rename, SESSION_MS, setPassword, startSession, whose, type Stored } from './accounts.ts'
import { answer, cookieNamed, sameOrigin, secure } from './admin-auth.ts'
import { readOp, type Op } from './library.ts'
import { Busy, hashPassword, outdated, samePassword } from './passwords.ts'
import { passKey, roomPass } from './room-pass.ts'
import { isRoomCode } from './rooms-admin.ts'

/** Everything the site answers about accounts. Each route in app/api/account is one of these functions. */
export const COOKIE = 'matinee_session'
const sessionCookie = (request: Request, token: string): Record<string, string> => ({ 'Set-Cookie': `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? SESSION_MS / 1000 : 0}${secure(request) ? '; Secure' : ''}` })
const tokenOf = (request: Request): string | undefined => cookieNamed(request, COOKIE)
const shown = ({ id, name, email }: Account): Account => ({ id, name, email })
const no = (status: number, error: string, field?: Field, headers?: Record<string, string>): Response => answer({ error, ...(field ? { field } : {}) }, status, headers)

/**
 * Counts tries and says how long to wait once there are too many. A try is counted before the password is looked at,
 * so a hundred sent in the same moment are not a hundred free ones; one that turns out right is taken back.
 */
export interface Gate { take: (who: string, now?: number) => number; undo: (who: string) => void; forget: (who: string) => void }
export function gate(most: number, windowMs: number): Gate {
  const tries = new Map<string, number[]>()
  return {
    take: (who, now = Date.now()) => {
      const recent = (tries.get(who) ?? []).filter((t) => t > now - windowMs)
      if (recent.length >= most) return Math.max(1, Math.ceil((recent[0]! + windowMs - now) / 1000))
      // Somebody inventing names must not be able to fill the memory: what has run out goes first, then the oldest.
      if (tries.size > 20_000) { for (const [k, v] of tries) if (v.at(-1)! <= now - windowMs) tries.delete(k); for (const k of tries.keys()) { if (tries.size <= 20_000) break; tries.delete(k) } }
      tries.delete(who); tries.set(who, [...recent, now])
      return 0
    },
    undo: (who) => { const left = tries.get(who)?.slice(0, -1); if (left?.length) tries.set(who, left); else tries.delete(who) },
    forget: (who) => { tries.delete(who) },
  }
}
/**
 * One address may be wrong five times in five minutes about one account, and thirty times in a quarter of an hour altogether. Everybody together may be wrong
 * twenty times a minute about one account. So one person cannot shut another out: their own five tries are used up long before that.
 */
interface Gates { pair: Gate; address: Gate; email: Gate; joins: Gate; confirm: Gate }
const fresh = (): Gates => ({ pair: gate(5, 5 * 60_000), address: gate(30, 15 * 60_000), email: gate(20, 60_000), joins: gate(20, 3600_000), confirm: gate(5, 5 * 60_000) })
const hold = globalThis as { matineeGates?: Gates }
const gates = (): Gates => (hold.matineeGates ??= fresh())
export const resetGates = (): void => { hold.matineeGates = undefined }
/** The address the nearest proxy saw. What is written further to the left was sent by the browser, which can write anything there. */
export const nearest = (request: Request): string => (request.headers.get('x-forwarded-for') ?? '').split(',').at(-1)!.trim().slice(0, 64) || 'unknown'
const slow = (seconds: number): Response => no(429, `Too many tries. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`, undefined, { 'Retry-After': String(seconds) })

/** The body, when it is JSON, says so, and is not too big. Anything else is an empty object. */
async function read(request: Request, most = 20_000): Promise<Record<string, unknown> | 'big'> {
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json') || !request.body) return {}
  const parts: Uint8Array[] = []
  let size = 0
  try {
    for await (const part of request.body as unknown as AsyncIterable<Uint8Array>) { if ((size += part.byteLength) > most) return 'big'; parts.push(part) }
    const v: unknown = JSON.parse(Buffer.concat(parts).toString('utf8'))
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
  } catch { return {} }
}
/** The door for everything that changes something: it must come from a page of this site. Trouble on the server is answered in words, and never with what went wrong inside. */
const change = (run: (request: Request) => Promise<Response>) => async (request: Request): Promise<Response> => {
  if (!sameOrigin(request)) return no(403, 'This request did not come from Matinee.')
  try { return await run(request) } catch (e) {
    if (e instanceof Busy) return no(503, 'Many people are signing in right now. Try again in a moment.')
    console.error('Accounts:', e instanceof Error ? e.message : e)
    return no(500, 'Something went wrong on the server. Try again in a moment.')
  }
}
/** The same, for what only somebody who is signed in may do. The account is always the one the session belongs to. */
const member = (run: (request: Request, me: Stored) => Promise<Response> | Response) => change(async (request) => {
  const found = whose(tokenOf(request))
  return found ? run(request, found.account) : no(401, 'Sign in first.')
})

/** Who is signed in, with their library. Nobody is a normal answer, because the whole site is open without an account. */
export function whoami(request: Request): Response {
  const token = tokenOf(request)
  if (!token) return answer({ account: null })
  try {
    const found = whose(token)
    if (!found) return answer({ account: null }, 200, sessionCookie(request, ''))
    return answer({ account: shown(found.account), library: libraryOf(found.account.id) }, 200, found.renewed ? sessionCookie(request, token) : {})
  } catch (e) { console.error('Accounts:', e instanceof Error ? e.message : e); return no(500, 'Your account could not be opened just now.') }
}

export const signUp = change(async (request) => {
  const body = await read(request)
  if (body === 'big') return no(413, 'That is too long.')
  const [name, email, password] = [tidyName(body.name), tidyEmail(body.email), body.password]
  for (const [field, problem] of [['name', nameProblem(name)], ['email', emailProblem(email)], ['password', passwordProblem(password)]] as const) if (problem) return no(400, problem, field)
  const wait = gates().joins.take(nearest(request))
  if (wait) return slow(wait)
  const taken = (): Response => no(409, 'There is an account with this email address already. Sign in instead.', 'email')
  if (byEmail(email)) return taken()
  const hash = await hashPassword(password as string)
  const account = createAccount({ name, email, password: hash })
  if (!account) return taken()
  return answer({ account }, 201, sessionCookie(request, startSession({ id: account.id, password: hash }, tokenOf(request))!))
})

export const signIn = change(async (request) => {
  const body = await read(request)
  if (body === 'big') return no(413, 'That is too long.')
  const email = tidyEmail(body.email)
  const password = typeof body.password === 'string' ? body.password : ''
  if (emailProblem(email)) return no(400, emailProblem(email), 'email')
  if (!password) return no(400, passwordProblem(''), 'password')
  const { pair, address, email: everyone } = gates()
  const from = nearest(request)
  const both = `${from} ${email}`
  const taken: [Gate, string][] = []
  for (const [g, who] of [[pair, both], [address, from], [everyone, email]] as const) {
    const wait = g.take(who)
    if (wait) { for (const [t, w] of taken) t.undo(w); return slow(wait) }
    taken.push([g, who])
  }
  const giveBack = (): void => { for (const [t, w] of taken) t.undo(w) }
  const wrong = (): Response => no(401, 'That email address and password do not belong together.', 'password')
  const found = byEmail(email)
  let right: boolean
  // A password longer than any account may have is as wrong as any other, and takes as long.
  try { right = await samePassword([...password].length > 1024 ? '' : password, found?.password ?? null) } catch (e) { giveBack(); throw e }
  if (!found || !right) return wrong()
  giveBack(); pair.forget(both)
  let hash = found.password
  if (outdated(hash)) { const better = await hashPassword(password); if (setPassword(found.id, hash, better, false)) hash = better }
  const token = startSession({ id: found.id, password: hash }, tokenOf(request))
  return token ? answer({ account: shown(found) }, 200, sessionCookie(request, token)) : wrong()
})

/** Ends this session, or every session of the account when asked to. */
export const signOut = change(async (request) => {
  const body = await read(request)
  const token = tokenOf(request)
  if (body !== 'big' && body.everywhere === true) { const me = whose(token); if (me) endAllSessions(me.account.id) }
  endSession(token)
  return answer({ ok: true }, 200, sessionCookie(request, ''))
})

export const changeName = member(async (request, me) => {
  const body = await read(request)
  const name = tidyName(body === 'big' ? '' : body.name)
  if (!name) return no(400, nameProblem(name), 'name')
  rename(me.id, name)
  return answer({ account: shown({ ...me, name }) })
})

/** Checks the password of somebody who is signed in already, so that a browser left open is not enough to take the account over. Null when it is right. */
async function confirm(me: Stored, password: unknown, field: Field): Promise<Response | null> {
  if (typeof password !== 'string' || !password) return no(400, 'Enter your current password.', field)
  const wait = gates().confirm.take(me.id)
  if (wait) return slow(wait)
  if (!(await samePassword([...password].length > 1024 ? '' : password, me.password))) return no(403, 'That is not your current password.', field)
  gates().confirm.forget(me.id)
  return null
}
export const changePassword = member(async (request, me) => {
  const body = await read(request)
  if (body === 'big') return no(413, 'That is too long.')
  const problem = passwordProblem(body.password)
  if (problem) return no(400, problem, 'password')
  const refused = await confirm(me, body.current, 'current')
  if (refused) return refused
  const hash = await hashPassword(body.password as string)
  if (!setPassword(me.id, me.password, hash, true)) return no(409, 'The password was changed somewhere else just now. Sign in again.')
  // Every session has ended, this one too. This browser gets a new one.
  const token = startSession({ id: me.id, password: hash }, null)
  return token ? answer({ ok: true }, 200, sessionCookie(request, token)) : no(401, 'Sign in again.')
})
export const removeAccount = member(async (request, me) => {
  const body = await read(request)
  const refused = await confirm(me, body === 'big' ? '' : body.password, 'current')
  if (refused) return refused
  if (!deleteAccount(me.id, me.password)) return no(409, 'The password was changed somewhere else just now. Sign in again.')
  return answer({ ok: true }, 200, sessionCookie(request, ''))
})

/**
 * Changes to the library of whoever is signed in. The page says whose library it believes it is changing; when another account has signed in
 * since, in another tab, nothing is written and the page is told to look again.
 */
export const library = member(async (request, me) => {
  const body = await read(request, MOST_LIBRARY * 2)
  if (body === 'big') return no(413, 'This is more than an account can hold.')
  if (body.account !== me.id) return no(409, 'Another account is signed in now.')
  const ops = Array.isArray(body.ops) && body.ops.length <= 200 ? body.ops.map(readOp) : [null]
  if (ops.some((op) => op === null)) return no(400, 'That is not a change to a library.')
  const done = changeLibrary(me.id, ops as Op[])
  return done === 'done' ? answer({ ok: true }) : done === 'full' ? no(413, 'This is more than an account can hold.') : no(401, 'Sign in first.')
})

/** A pass for one watch-together room, with the name of whoever is signed in. */
export const pass = member(async (request, me) => {
  const body = await read(request)
  if (body === 'big' || !isRoomCode(body.room)) return no(400, 'That is not a room code.')
  const key = passKey()
  return key ? answer({ pass: roomPass(key, body.room, me.name) }) : no(404, 'Rooms do not take passes on this copy of Matinee.')
})
