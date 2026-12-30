'use client'
import { useSyncExternalStore } from 'react'

/** Everything a person saves stays in their own browser. There are no accounts and nothing is sent anywhere. */
export interface Saved {
  liked: string[]; disliked: string[]; later: string[]
  history: { id: string; at: number; seconds: number; length: number }[]
  lists: { id: string; name: string; films: string[] }[]
  name: string
}
const KEY = 'matinee'
const EMPTY: Saved = { liked: [], disliked: [], later: [], history: [], lists: [], name: '' }
const strings = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string'))] : [])

/** Reads saved data that may come from an older version or have been edited by hand. */
export function parse(text: string | null): Saved {
  let v: Record<string, unknown>
  try { v = JSON.parse(text ?? '{}') ?? {} } catch { return EMPTY }
  const list = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter((i) => i && typeof i === 'object') : [])
  return {
    liked: strings(v.liked), disliked: strings(v.disliked), later: strings(v.later), name: typeof v.name === 'string' ? v.name.slice(0, 24) : '',
    history: list(v.history).filter((h) => typeof h.id === 'string' && Number.isFinite(h.seconds) && Number.isFinite(h.at)).map((h) => ({ id: h.id as string, at: h.at as number, seconds: h.seconds as number, length: Number(h.length) || 0 })),
    lists: list(v.lists).filter((l) => typeof l.id === 'string' && typeof l.name === 'string').map((l) => ({ id: l.id as string, name: l.name as string, films: strings(l.films) })),
  }
}

/** The library as a file somebody can keep, or take to another browser. */
export const pack = (s: Saved, now = new Date()): string => `${JSON.stringify({ matinee: 'library', saved: now.toISOString(), ...s }, null, 1)}\n`
/** Reads such a file. Null when it is some other file. */
export function unpack(text: string): Saved | null {
  try { return (JSON.parse(text) as { matinee?: unknown } | null)?.matinee === 'library' ? parse(text) : null } catch { return null }
}
/** Puts a kept copy together with what is here now. Nothing that is here is lost; for a film in both histories the later viewing counts. */
export function merge(now: Saved, copy: Saved): Saved {
  const both = (a: string[], b: string[]): string[] => [...new Set([...a, ...b])]
  const liked = both(now.liked, copy.liked.filter((id) => !now.disliked.includes(id)))
  const seen = new Set<string>()
  return {
    liked, disliked: both(now.disliked, copy.disliked).filter((id) => !liked.includes(id)), later: both(now.later, copy.later), name: now.name || copy.name,
    history: [...now.history, ...copy.history].sort((a, b) => b.at - a.at).filter((h) => !seen.has(h.id) && seen.add(h.id)).slice(0, 400),
    lists: [...now.lists.map((l) => { const same = copy.lists.find((c) => c.id === l.id); return same ? { ...l, films: both(l.films, same.films) } : l }), ...copy.lists.filter((c) => !now.lists.some((l) => l.id === c.id))],
  }
}

let current: Saved | null = null
const listeners = new Set<() => void>()
/** True while the newest change exists only in this tab, because the browser refused to store it. */
let unsaved = false
/** Storage can be switched off altogether, and then even reading it throws. What this tab already knows is the fallback. */
const stored = (): Saved => { try { return parse(localStorage.getItem(KEY)) } catch { return current ?? EMPTY } }
export const load = (): Saved => (current ??= stored())
if (typeof window !== 'undefined') addEventListener('storage', (e) => { if (!unsaved && (e.key === KEY || e.key === null)) { current = null; listeners.forEach((l) => l()) } })

export function save(change: (s: Saved) => Partial<Saved>): void {
  // Read again first: another tab may have saved something in the meantime. Unless storage refused our last change: then this tab holds the newest copy.
  const now = unsaved && current ? current : stored()
  current = { ...now, ...change(now) }
  try { localStorage.setItem(KEY, JSON.stringify(current)); unsaved = false } catch { unsaved = true /* storage is full or blocked: it still works until the tab closes */ }
  listeners.forEach((l) => l())
}
export const useSaved = (): Saved => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, load, () => EMPTY)
const flip = (list: string[], id: string): string[] => (list.includes(id) ? list.filter((x) => x !== id) : [id, ...list])

export const act = {
  like: (id: string) => save((s) => ({ liked: flip(s.liked, id), disliked: s.disliked.filter((x) => x !== id) })),
  dislike: (id: string) => save((s) => ({ disliked: flip(s.disliked, id), liked: s.liked.filter((x) => x !== id) })),
  later: (id: string) => save((s) => ({ later: flip(s.later, id) })),
  progress: (id: string, seconds: number, length: number) => save((s) => ({ history: [{ id, at: Date.now(), seconds, length }, ...s.history.filter((h) => h.id !== id)].slice(0, 400) })),
  forget: (id: string) => save((s) => ({ history: s.history.filter((h) => h.id !== id) })),
  /** Empties the watch history. Likes, lists and watch later are not history and stay. */
  forgetAll: () => save(() => ({ history: [] })),
  newList: (name: string, film?: string) => save((s) => ({ lists: [...s.lists, { id: crypto.randomUUID(), name: name.trim().slice(0, 60) || 'My list', films: film ? [film] : [] }] })),
  inList: (list: string, film: string) => save((s) => ({ lists: s.lists.map((l) => (l.id === list ? { ...l, films: flip(l.films, film) } : l)) })),
  renameList: (list: string, name: string) => save((s) => ({ lists: s.lists.map((l) => (l.id === list ? { ...l, name: name.trim().slice(0, 60) || l.name } : l)) })),
  dropList: (list: string) => save((s) => ({ lists: s.lists.filter((l) => l.id !== list) })),
  restore: (copy: Saved) => save((s) => merge(s, copy)),
  name: (name: string) => save(() => ({ name: name.slice(0, 24) })),
}
/** Started, but not finished. The last few minutes are usually credits. */
export const unfinished = (s: Saved): Saved['history'] => s.history.filter((h) => h.seconds > 20 && h.length > 0 && h.seconds < h.length * 0.94)
