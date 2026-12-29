import { record } from '@/lib/activity'
import { addressOf, adminKey, answer, bodyOf, endSession, refuse, sameKey, sessionCookie, sessionOf, signInLimits, startSession } from '@/lib/admin-auth'

/** Signing in: the key is compared, wrong tries are counted, and the right one is answered with the session cookie. */
export async function POST(request: Request): Promise<Response> {
  const no = refuse(request, { change: true, open: true })
  if (no) return no
  const key = adminKey()!
  const who = addressOf(request)
  const { perAddress, everyone } = signInLimits()
  const wait = Math.max(perAddress.wait(who), everyone.wait('all'))
  if (wait > 0) return answer({ error: `Too many wrong tries. Try again in ${Math.ceil(wait / 60)} ${Math.ceil(wait / 60) === 1 ? 'minute' : 'minutes'}.` }, 429, { 'Retry-After': String(wait) })
  const body = (await bodyOf(request)) as { key?: unknown } | null
  if (!sameKey(body?.key, key)) {
    perAddress.miss(who); everyone.miss('all')
    record('access', 'A wrong key was tried at sign-in')
    return answer({ error: 'That is not the key.' }, 401)
  }
  perAddress.forget(who)
  record('access', 'Signed in')
  return answer({ ok: true }, 200, { 'Set-Cookie': sessionCookie(request, startSession(key)) })
}

/** Signing out ends the session on the server as well as in the browser. */
export function DELETE(request: Request): Response {
  const no = refuse(request, { change: true })
  if (no) return no
  endSession(adminKey()!, sessionOf(request))
  record('access', 'Signed out')
  return answer({ ok: true }, 200, { 'Set-Cookie': sessionCookie(request, '') })
}
