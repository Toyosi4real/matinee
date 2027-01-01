'use client'
import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import { emailProblem, LEAST_PASSWORD, MOST_NAME, MOST_PASSWORD, nameProblem, passwordProblem, type Account, type Field } from '@/lib/account-rules'
import { isEmpty } from '@/lib/library'
import { ask, dropSources, flush, tellOthers, useSaved, useWho } from '@/lib/store'
import { Check, Hidden, Shown } from './icons'

interface Said { field?: Field | undefined; text: string }
/** Asks the server for something. Null when it was done; otherwise what went wrong, and which field it is about. */
async function call(path: string, method: string, body: object): Promise<Said | null> {
  try {
    const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (r.ok) return null
    const d = (await r.json().catch(() => ({}))) as { error?: string; field?: Field }
    return { field: d.field, text: d.error ?? 'That did not work. Try again in a moment.' }
  } catch { return { text: 'The server could not be reached. Check your connection and try again.' } }
}

interface InputProps { label: string; field: Field; value: string; onChange: (v: string) => void; said: Said | null; hint?: string; autoComplete: string; type?: 'text' | 'email' | 'password'; maxLength: number; autoFocus?: boolean }
function Input({ label, field, value, onChange, said, hint, autoComplete, type = 'text', maxLength, autoFocus }: InputProps) {
  const id = useId()
  const [show, setShow] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const wrong = said?.field === field ? said.text : ''
  // A new answer about this field brings the keyboard back to it, even when it says the same as the last one.
  useEffect(() => { if (said?.field === field) input.current?.focus() }, [said, field])
  return (
    <div className="who-field">
      <label htmlFor={id}>{label}</label>
      <span className="who-box">
        <input ref={input} id={id} name={field === 'current' ? 'current-password' : field} type={type === 'password' && show ? 'text' : type} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} maxLength={maxLength} autoFocus={autoFocus}
          required aria-invalid={wrong ? true : undefined} aria-describedby={[wrong && `${id}-wrong`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined} {...(type === 'text' && !show ? {} : { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false })} />
        {type === 'password' && <button type="button" aria-label="Show the password" aria-pressed={show} aria-controls={id} title={show ? 'Hide the password' : 'Show the password'} onClick={() => setShow(!show)}>{show ? <Hidden /> : <Shown />}</button>}
      </span>
      {wrong && <p className="who-wrong" id={`${id}-wrong`} role="alert">{wrong}</p>}
      {hint && <p className="who-hint" id={`${id}-hint`}>{hint}</p>}
    </div>
  )
}
const Wrong = ({ said }: { said: Said | null }) => (said && !said.field ? <p className="who-wrong" role="alert">{said.text}</p> : null)

/** Says that what is in this browser comes along, when there is something. */
function ComesAlong() {
  const saved = useSaved()
  return isEmpty(saved) ? null : <p className="who-along"><Check width={17} height={17} />What is saved in this browser now moves into your account.</p>
}
const other = (path: string, next: string): string => (next === '/library' ? path : `${path}?next=${encodeURIComponent(next)}`)
/** The whole page is loaded again, so nothing of who was here before is left in it. */
const go = (to: string): void => { tellOthers(); location.assign(to) }

export function SignUp({ next }: { next: string }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [said, setSaid] = useState<Said | null>(null)
  const [busy, setBusy] = useState(false)
  const send = async (): Promise<void> => {
    for (const [field, text] of [['name', nameProblem(name)], ['email', emailProblem(email)], ['password', passwordProblem(password)]] as const) if (text) { setSaid({ field, text }); return }
    setBusy(true); setSaid(null)
    const wrong = await call('/api/account/sign-up', 'POST', { name, email, password })
    if (wrong) { setSaid(wrong); setBusy(false) } else go(next)
  }
  return (
    <form className="empty wrap who" method="post" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) void send() }}>
      <p className="eyebrow">Your account</p>
      <h1 className="display">Sign up</h1>
      <p>Your likes, lists and the place you stopped in each film go with you to every device. Everything on Matinee stays free to watch without an account.</p>
      <Input label="Name" field="name" value={name} onChange={setName} said={said} autoComplete="name" maxLength={MOST_NAME} hint="Shown to the others when you watch together." autoFocus />
      <Input label="Email" field="email" type="email" value={email} onChange={setEmail} said={said} autoComplete="email" maxLength={254} />
      <Input label="Password" field="password" type="password" value={password} onChange={setPassword} said={said} autoComplete="new-password" maxLength={MOST_PASSWORD} hint={`At least ${LEAST_PASSWORD} characters. A few words in a row work well.`} />
      <ComesAlong />
      <Wrong said={said} />
      <button type="submit" className="btn main" aria-disabled={busy}>{busy ? 'Making your account…' : 'Sign up'}</button>
      <p>Have an account? <Link href={other('/sign-in', next)} className="meant">Sign in</Link></p>
    </form>
  )
}

export function SignIn({ next }: { next: string }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [said, setSaid] = useState<Said | null>(null)
  const [busy, setBusy] = useState(false)
  const send = async (): Promise<void> => {
    for (const [field, text] of [['email', emailProblem(email)], ['password', password ? '' : passwordProblem('')]] as const) if (text) { setSaid({ field, text }); return }
    setBusy(true); setSaid(null)
    const wrong = await call('/api/account/sign-in', 'POST', { email, password })
    if (wrong) { setSaid(wrong); setBusy(false) } else go(next)
  }
  return (
    <form className="empty wrap who" method="post" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) void send() }}>
      <p className="eyebrow">Your account</p>
      <h1 className="display">Sign in</h1>
      <Input label="Email" field="email" type="email" value={email} onChange={setEmail} said={said} autoComplete="username" maxLength={254} autoFocus />
      <Input label="Password" field="password" type="password" value={password} onChange={setPassword} said={said} autoComplete="current-password" maxLength={MOST_PASSWORD} />
      <ComesAlong />
      <Wrong said={said} />
      <button type="submit" className="btn main" aria-disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      <p>New here? <Link href={other('/sign-up', next)} className="meant">Sign up</Link></p>
    </form>
  )
}

function NameForm({ account }: { account: Account }) {
  const [name, setName] = useState(account.name)
  const [said, setSaid] = useState<Said | null>(null)
  const [done, setDone] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async (): Promise<void> => {
    setDone('')
    if (nameProblem(name)) { setSaid({ field: 'name', text: nameProblem(name) }); return }
    setBusy(true); setSaid(null)
    const wrong = await call('/api/account', 'PATCH', { name })
    setBusy(false)
    if (wrong) { setSaid(wrong); return }
    setDone('Your name has been changed.'); tellOthers(); void ask()
  }
  return (
    <form className="who-card" method="post" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) void send() }}>
      <header><h2>Name</h2><p>Shown to the others when you watch together.</p></header>
      <Input label="Name" field="name" value={name} onChange={(v) => { setName(v); setDone('') }} said={said} autoComplete="name" maxLength={MOST_NAME} />
      <Wrong said={said} />
      <button type="submit" className="btn small" aria-disabled={busy}>Save name</button>
      <p className="who-done" role="status">{done}</p>
    </form>
  )
}

function PasswordForm({ account }: { account: Account }) {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [said, setSaid] = useState<Said | null>(null)
  const [done, setDone] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async (): Promise<void> => {
    setDone('')
    for (const [field, text] of [['current', current ? '' : 'Enter your current password.'], ['password', passwordProblem(password)]] as const) if (text) { setSaid({ field, text }); return }
    setBusy(true); setSaid(null)
    const wrong = await call('/api/account/password', 'POST', { current, password })
    setBusy(false)
    if (wrong) { setSaid(wrong); return }
    setCurrent(''); setPassword(''); setDone('Your password has been changed. Every other device has been signed out.')
  }
  return (
    <form className="who-card" method="post" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) void send() }}>
      <header><h2>Password</h2><p>Changing it signs out every other device.</p></header>
      {/* A password manager needs to know which account the new password is for. */}
      <input type="email" name="email" value={account.email} autoComplete="username" readOnly hidden />
      <Input label="Current password" field="current" type="password" value={current} onChange={(v) => { setCurrent(v); setDone('') }} said={said} autoComplete="current-password" maxLength={MOST_PASSWORD} />
      <Input label="New password" field="password" type="password" value={password} onChange={(v) => { setPassword(v); setDone('') }} said={said} autoComplete="new-password" maxLength={MOST_PASSWORD} hint={`At least ${LEAST_PASSWORD} characters.`} />
      <Wrong said={said} />
      <button type="submit" className="btn small" aria-disabled={busy}>{busy ? 'Changing it…' : 'Change password'}</button>
      <p className="who-done" role="status">{done}</p>
    </form>
  )
}

function Out() {
  const [said, setSaid] = useState<Said | null>(null)
  const [busy, setBusy] = useState(false)
  const out = async (everywhere: boolean): Promise<void> => {
    if (busy) return
    setBusy(true); setSaid(null)
    await flush()
    const wrong = await call('/api/account/sign-out', 'POST', { everywhere })
    if (wrong) { setSaid(wrong); setBusy(false); return }
    go('/')
  }
  return (
    <section className="who-card">
      <header><h2>Sign out</h2><p>Your library stays in your account. Nothing of it stays in this browser, apart from sources you added yourself, which come back when you sign in here again.</p></header>
      <div className="chips">
        <button type="button" className="btn small" aria-disabled={busy} onClick={() => void out(false)}>Sign out</button>
        <button type="button" className="btn small" aria-disabled={busy} onClick={() => void out(true)}>Sign out everywhere</button>
      </div>
      <Wrong said={said} />
    </section>
  )
}

function Remove({ account }: { account: Account }) {
  const [password, setPassword] = useState('')
  const [said, setSaid] = useState<Said | null>(null)
  const [busy, setBusy] = useState(false)
  const send = async (): Promise<void> => {
    if (!password) { setSaid({ field: 'current', text: 'Enter your current password.' }); return }
    setBusy(true); setSaid(null)
    const wrong = await call('/api/account', 'DELETE', { password })
    if (wrong) { setSaid(wrong); setBusy(false); return }
    dropSources(); go('/')
  }
  return (
    <form className="who-card danger" method="post" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) void send() }}>
      <header><h2>Delete account</h2><p>Your account, likes, lists and history are deleted at once and cannot be brought back. To keep a copy, save one from <Link href="/library" className="meant">your library</Link> first.</p></header>
      <input type="email" name="email" value={account.email} autoComplete="username" readOnly hidden />
      <Input label="Your password, to confirm" field="current" type="password" value={password} onChange={setPassword} said={said} autoComplete="current-password" maxLength={MOST_PASSWORD} />
      <Wrong said={said} />
      <button type="submit" className="btn small" aria-disabled={busy}>{busy ? 'Deleting…' : 'Delete my account'}</button>
    </form>
  )
}

export function AccountPage({ account }: { account: Account }) {
  const who = useWho()
  // Signed out in another tab, or come back to with the back button: this page is not for whoever is here now.
  const stranger = who.state === 'out' || (who.account !== null && who.account.id !== account.id)
  useEffect(() => { if (stranger) location.replace(who.state === 'out' ? '/sign-in' : '/account') }, [stranger, who.state])
  if (stranger) return null
  return (
    <div className="wrap who-page">
      <header className="page-head">
        <p className="eyebrow">Your account</p>
        <h1 className="display">{who.account?.name ?? account.name}</h1>
        <p className="muted">{account.email}</p>
      </header>
      <div className="who-cards"><NameForm account={account} /><Out /><PasswordForm account={account} /><Remove account={account} /></div>
    </div>
  )
}
