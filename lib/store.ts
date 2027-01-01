'use client'
import { useSyncExternalStore } from 'react'
import type { Account } from './account-rules.ts'
import { apply, EMPTY, isEmpty, parse, type Op, type Saved } from './library.ts'
import { read as readSources } from './my-sources.ts'

export { merge, pack, parse, unfinished, unpack, type Saved } from './library.ts'

/**
 * Where a person's things are kept. Without an account: in this browser, and nothing is sent anywhere. With one: on the server, and here only in memory,
 * so that nothing of it stays behind on a shared computer. What was saved in this browser before signing in is moved into the account.
 */
const KEY = 'matinee'
const SOURCES = 'matinee-sources'

let current: Saved | null = null
const listeners = new Set<() => void>()
const tell = (): void => listeners.forEach((l) => l())
/** True while the newest change exists only in this tab, because the browser refused to store it. */
let unsaved = false
/** Storage can be switched off altogether, and then even reading it throws. What this tab already knows is the fallback. */
const stored = (): Saved => { try { return parse(localStorage.getItem(KEY)) } catch { return current ?? EMPTY } }
/** What this browser itself holds, whoever is signed in. */
const inBrowser = (): Saved => (current ??= stored())

/** `asking` until the server has said who is signed in. Until then things are kept in the browser, and move into the account a moment later. */
export interface Who { state: 'asking' | 'out' | 'in'; account: Account | null; trouble: string }
const ASKING: Who = { state: 'asking', account: null, trouble: '' }
let who: Who = ASKING
let mine: Saved = EMPTY
const setWho = (next: Who): void => { who = next; tell() }
let settled: () => void = () => undefined
/** Done once it is known whose library this is. */
export const ready = new Promise<void>((done) => { settled = done })

export const load = (): Saved => (who.account ? mine : inBrowser())

/** Makes one change. What it is depends on how things are now, for example whether the film is liked already. */
function perform(make: (s: Saved) => Op): void {
  if (who.account) {
    const op = make(mine)
    mine = apply(mine, op)
    // The place in a film is saved every few seconds. Only the newest one still has to be sent.
    if (op.do === 'progress') queue = queue.filter((q, i) => i < sending || q.do !== 'progress' || q.film !== op.film)
    queue.push(op)
    tell()
    void send()
    return
  }
  // Read again first: another tab may have saved something in the meantime. Unless storage refused our last change: then this tab holds the newest copy.
  const now = unsaved && current ? current : stored()
  current = apply(now, make(now))
  try { localStorage.setItem(KEY, JSON.stringify(current)); unsaved = false } catch { unsaved = true /* storage is full or blocked: it still works until the tab closes */ }
  tell()
}

// Changes on their way to the account, oldest first. They are safe to send twice, so one that got no answer is simply sent again.
let queue: Op[] = []
let sending = 0
let sent = 0
let leaving = false
let again: ReturnType<typeof setTimeout> | undefined
let tries = 0
const post = (path: string, body: unknown): Promise<Response> => {
  const text = JSON.stringify(body)
  // A browser finishes a small request even when the page is being left.
  return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: text, keepalive: text.length < 60_000 })
}
async function send(): Promise<void> {
  const account = who.account
  if (!account || queue.length === 0) return
  if (leaving) { void post('/api/account/library', { account: account.id, ops: queue.slice(0, 200) }).catch(() => undefined); return }
  if (sending) return
  clearTimeout(again)
  const batch = queue.slice(0, 200)
  sending = batch.length
  let status = 0
  try { status = (await post('/api/account/library', { account: account.id, ops: batch })).status } catch { /* no connection */ }
  sending = 0
  if (who.account?.id !== account.id) return
  if (status === 200) {
    queue = queue.slice(batch.length); sent++; tries = 0
    if (who.trouble) setWho({ ...who, trouble: '' })
    void send()
  } else if (status === 401 || status === 409) { queue = []; void ask() }
  else if (status === 413 || status === 400) {
    queue = queue.slice(batch.length); sent++
    await ask()
    if (who.account) setWho({ ...who, trouble: status === 413 ? 'Your account is full, so the last change was not kept. Remove a list you do not need any more.' : 'The last change could not be kept.' })
  } else {
    if (!who.trouble) setWho({ ...who, trouble: 'Your last changes are not in your account yet. Matinee keeps trying while this page is open.' })
    again = setTimeout(() => void send(), Math.min(60_000, 2000 * 2 ** tries++))
  }
}
/** Waits for what is still on its way, but not for long. */
export async function flush(): Promise<void> { for (let i = 0; i < 30 && queue.length > 0; i++) { void send(); await new Promise((r) => setTimeout(r, 100)) } }

/** The sources a person added belong to whoever added them: each account on this browser has its own list. */
export const sourcesKey = (): string => (who.account ? `${SOURCES}:${who.account.id}` : SOURCES)
function adoptSources(): void {
  try {
    const [own, loose] = [readSources(localStorage.getItem(sourcesKey())), readSources(localStorage.getItem(SOURCES))]
    if (loose.length === 0) return
    const all = [...own, ...loose.filter((s) => !own.some((o) => o.url === s.url))]
    localStorage.setItem(sourcesKey(), JSON.stringify(all.slice(0, 30)))
    if (all.length > 30) localStorage.setItem(SOURCES, JSON.stringify(all.slice(30))); else localStorage.removeItem(SOURCES)
  } catch { /* storage is blocked: there is nothing to move */ }
}
/** Moves what this browser holds into the account that is signed in. It leaves the browser only after the server has said that it has it. */
async function adopt(account: Account): Promise<void> {
  const held = unsaved && current ? current : stored()
  if (isEmpty(held)) return
  const library = { ...held, name: '' }
  mine = apply(mine, { do: 'merge', library }); tell()
  let status = 0
  try { status = (await post('/api/account/library', { account: account.id, ops: [{ do: 'merge', library }] })).status } catch { /* it stays in the browser and is moved the next time */ }
  if (status !== 200) {
    if (who.account?.id === account.id) setWho({ ...who, trouble: status === 413 ? 'What was saved in this browser does not fit into your account. It is still in this browser.' : 'What was saved in this browser is not in your account yet. It is still here, and Matinee tries again when you come back.' })
    return
  }
  sent++
  if (JSON.stringify(unsaved && current ? current : stored()) !== JSON.stringify(held)) return // another tab added something: that goes the next time
  current = null; unsaved = false
  try { localStorage.removeItem(KEY) } catch { /* storage is blocked, so it was never there */ }
}

let asked = 0
let askAgain: ReturnType<typeof setTimeout> | undefined
/** Asks the server who is signed in, and for their library. */
export async function ask(): Promise<void> {
  const turn = ++asked
  const before = sent
  clearTimeout(askAgain)
  let d: { account: Account | null; library?: unknown }
  try {
    const r = await fetch('/api/account', { cache: 'no-store' })
    if (!r.ok) throw new Error(String(r.status))
    d = (await r.json()) as typeof d
  } catch {
    // Without an answer the films still play and things are kept in the browser. They move into the account once it can be reached.
    settled()
    if (turn === asked) askAgain = setTimeout(() => void ask(), 15_000)
    return
  }
  if (turn !== asked) return
  // Something was saved while the answer was on its way, and may be missing from it.
  if (sent !== before) return ask()
  if (!d.account) { queue = []; mine = EMPTY; setWho({ state: 'out', account: null, trouble: '' }); settled(); return }
  if (who.account?.id !== d.account.id) queue = []
  mine = queue.reduce(apply, parse(JSON.stringify(d.library ?? {})))
  who = { state: 'in', account: d.account, trouble: who.account?.id === d.account.id ? who.trouble : '' }
  adoptSources()
  tell()
  settled()
  await adopt(d.account)
}

const channel = typeof window !== 'undefined' && 'BroadcastChannel' in window ? new BroadcastChannel('matinee-account') : null
/** Tells the other tabs that somebody signed in or out, or has another name. */
export const tellOthers = (): void => channel?.postMessage('changed')
/** When an account is deleted, its list of sources on this browser goes too. */
export function dropSources(): void { if (who.account) try { localStorage.removeItem(sourcesKey()) } catch { /* storage is blocked */ } }
if (typeof window !== 'undefined') {
  addEventListener('storage', (e) => { if (!unsaved && (e.key === KEY || e.key === null)) { current = null; tell() } })
  // First in line, so that the last thing the player saves as the page is left is sent at once.
  addEventListener('pagehide', () => { leaving = true; void send() }, { capture: true })
  addEventListener('pageshow', (e) => { leaving = false; if (e.persisted) void ask() })
  let hidden = 0
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') hidden = Date.now(); else if (who.state !== 'asking' && Date.now() - hidden > 30_000) void ask() })
  if (channel) channel.onmessage = () => void ask()
  void ask()
}

const listen = (l: () => void): (() => void) => { listeners.add(l); return () => listeners.delete(l) }
export const useSaved = (): Saved => useSyncExternalStore(listen, load, () => EMPTY)
export const useWho = (): Who => useSyncExternalStore(listen, () => who, () => ASKING)

const other = (list: string[], id: string): boolean => !list.includes(id)
export const act = {
  like: (id: string) => perform((s) => ({ do: 'like', film: id, on: other(s.liked, id) })),
  dislike: (id: string) => perform((s) => ({ do: 'dislike', film: id, on: other(s.disliked, id) })),
  later: (id: string) => perform((s) => ({ do: 'later', film: id, on: other(s.later, id) })),
  // Never earlier than what is there: a clock that was wrong once must not keep a film from being remembered.
  progress: (id: string, seconds: number, length: number) => perform((s) => ({ do: 'progress', film: id, at: Math.max(Date.now(), s.history.find((h) => h.id === id)?.at ?? 0), seconds, length })),
  forget: (id: string) => perform(() => ({ do: 'forget', film: id })),
  /** Empties the watch history. Likes, lists and watch later are not history and stay. */
  forgetAll: () => perform((s) => ({ do: 'forgetAll', at: Math.max(Date.now(), ...s.history.map((h) => h.at)) })),
  newList: (name: string, film?: string) => perform(() => ({ do: 'newList', list: crypto.randomUUID(), name: name.slice(0, 200), ...(film ? { film } : {}) })),
  inList: (list: string, film: string) => perform((s) => ({ do: 'inList', list, film, on: other(s.lists.find((l) => l.id === list)?.films ?? [], film) })),
  renameList: (list: string, name: string) => perform(() => ({ do: 'renameList', list, name: name.slice(0, 200) })),
  dropList: (list: string) => perform(() => ({ do: 'dropList', list })),
  restore: (copy: Saved) => perform(() => ({ do: 'merge', library: copy })),
  name: (name: string) => perform(() => ({ do: 'name', name: name.slice(0, 24) })),
}
