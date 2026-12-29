'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Lock } from './icons'

/** Shown when the server has no key: the admin area does not exist, and this says how to make it. */
export function AdminOff({ short, least }: { short: boolean; least: number }) {
  return (
    <div className="empty wrap setup ad-door">
      <p className="eyebrow">Control room</p>
      <h1 className="display">The admin area is switched off</h1>
      {short
        ? <p>The <code>ADMIN_KEY</code> on the server is too short to be safe, so it is ignored. It needs at least {least} characters.</p>
        : <p>It stays off until the server is given a key. Nobody can sign in, and nothing can be changed, without one.</p>}
      <ol>
        <li>Choose a long key that nobody could guess: {least} characters or more. A password manager can make one.</li>
        <li>Start the site with it: <code>ADMIN_KEY=your-long-key npm start</code>, or add a line <code>ADMIN_KEY=your-long-key</code> to <code>.env.local</code>.</li>
        <li>Open this page again and sign in with the key.</li>
      </ol>
      <p className="muted">The key is never shown on any page. Keep it out of git and out of screenshots.</p>
    </div>
  )
}

export function SignIn() {
  const router = useRouter()
  const [key, setKey] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async (): Promise<void> => {
    setBusy(true); setProblem('')
    try {
      const r = await fetch('/api/admin/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) })
      if (r.ok) { setKey(''); router.refresh(); return }
      setProblem(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Signing in did not work. Try again.')
    } catch { setProblem('The server could not be reached.') }
    setBusy(false)
  }
  return (
    <form className="empty wrap join ad-door" onSubmit={(e) => { e.preventDefault(); if (key && !busy) void send() }}>
      <p className="eyebrow">Control room</p>
      <h1 className="display">Owner only</h1>
      <p>This is where the films on show are chosen. Sign in with the admin key that was set on the server.</p>
      <label>Admin key<input type="password" name="key" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="current-password" autoFocus spellCheck={false} maxLength={1024} aria-describedby={problem ? 'ad-problem' : undefined} aria-invalid={problem ? true : undefined} /></label>
      {problem && <p className="ad-bad" id="ad-problem" role="alert">{problem}</p>}
      <button type="submit" className="btn main" disabled={!key || busy}><Lock width={17} height={17} />{busy ? 'Checking…' : 'Sign in'}</button>
    </form>
  )
}
