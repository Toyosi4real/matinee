/** What an account may be called and how it is protected. The form and the server use the same rules, so they always say the same thing. */
export const LEAST_PASSWORD = 10
export const MOST_PASSWORD = 1024
/** As long as a name can be in a watch-together room, where it is shown. */
export const MOST_NAME = 24
export interface Account { id: string; name: string; email: string }
export type Field = 'name' | 'email' | 'password' | 'current'

/** One line, no invisible characters, at most twenty-four characters long. */
export const tidyName = (v: unknown): string => (typeof v === 'string' ? [...v.normalize('NFC').replace(/[\s\p{C}]+/gu, ' ').trim()].slice(0, MOST_NAME).join('').trim() : '')
/** Two ways of writing one address are one address. */
export const tidyEmail = (v: unknown): string => (typeof v === 'string' ? v.normalize('NFC').trim().toLowerCase() : '')

export const nameProblem = (v: unknown): string => (tidyName(v) ? '' : 'Enter a name.')
export const emailProblem = (v: unknown): string => { const e = tidyEmail(v); return !e ? 'Enter your email address.' : e.length <= 254 && /^[^\s@\p{C}]+@[^\s@\p{C}]+$/u.test(e) ? '' : 'That is not an email address. It looks like name@example.com.' }
export const passwordProblem = (v: unknown): string => {
  const n = typeof v === 'string' ? [...v].length : 0
  return n === 0 ? 'Enter a password.' : n < LEAST_PASSWORD ? `Use at least ${LEAST_PASSWORD} characters. This has ${n}.` : n > MOST_PASSWORD ? `Use at most ${MOST_PASSWORD} characters.` : ''
}

/** Where to go after signing in. Only a place on this site: an invitation to sign in must not be able to lead somewhere else. */
export function nextPlace(v: unknown, otherwise = '/library'): string {
  if (typeof v !== 'string' || !/^\/(?![/\\])[^\\\p{C}]*$/u.test(v) || /^\/(sign-in|sign-up|api)(\/|\?|$)/.test(v)) return otherwise
  return v
}
