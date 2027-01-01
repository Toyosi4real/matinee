/** What a person saves: likes, history, lists. The same rules serve the browser, which keeps it for somebody without an account, and the server, which keeps it for everybody else. */
export interface Saved {
  liked: string[]; disliked: string[]; later: string[]
  history: { id: string; at: number; seconds: number; length: number }[]
  lists: { id: string; name: string; films: string[] }[]
  name: string
}
export const EMPTY: Saved = { liked: [], disliked: [], later: [], history: [], lists: [], name: '' }
const strings = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string'))] : [])

/** Reads saved data that may come from an older version or have been edited by hand. */
export function parse(text: string | null): Saved {
  let v: unknown
  try { v = JSON.parse(text ?? '{}') ?? {} } catch { return EMPTY }
  return tidy(v)
}
export function tidy(given: unknown): Saved {
  const v = (given && typeof given === 'object' ? given : {}) as Record<string, unknown>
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
/** True when there is nothing in it that somebody would miss. */
export const isEmpty = (s: Saved): boolean => !s.liked.length && !s.disliked.length && !s.later.length && !s.history.length && !s.lists.length

/**
 * One change to a library. It says what should be true afterwards ("liked: yes"), never "the other way round",
 * so a change that is sent twice, or from a second device that is a little behind, still ends where the person meant it to.
 */
export type Op =
  | { do: 'like' | 'dislike' | 'later'; film: string; on: boolean }
  | { do: 'progress'; film: string; at: number; seconds: number; length: number }
  | { do: 'forget'; film: string }
  | { do: 'forgetAll'; at: number }
  | { do: 'newList'; list: string; name: string; film?: string }
  | { do: 'inList'; list: string; film: string; on: boolean }
  | { do: 'renameList'; list: string; name: string }
  | { do: 'dropList'; list: string }
  | { do: 'merge'; library: Saved }
  | { do: 'name'; name: string }

const put = (list: string[], id: string, on: boolean): string[] => (on ? (list.includes(id) ? list : [id, ...list]) : list.filter((x) => x !== id))
export function apply(s: Saved, op: Op): Saved {
  switch (op.do) {
    case 'like': return { ...s, liked: put(s.liked, op.film, op.on), disliked: s.disliked.filter((x) => x !== op.film) }
    case 'dislike': return { ...s, disliked: put(s.disliked, op.film, op.on), liked: s.liked.filter((x) => x !== op.film) }
    case 'later': return { ...s, later: put(s.later, op.film, op.on) }
    case 'progress': {
      // Another device may have got further since. The later viewing counts.
      if (s.history.some((h) => h.id === op.film && h.at > op.at)) return s
      return { ...s, history: [{ id: op.film, at: op.at, seconds: op.seconds, length: op.length }, ...s.history.filter((h) => h.id !== op.film)].sort((a, b) => b.at - a.at).slice(0, 400) }
    }
    case 'forget': return { ...s, history: s.history.filter((h) => h.id !== op.film) }
    case 'forgetAll': return { ...s, history: s.history.filter((h) => h.at > op.at) }
    case 'newList': return s.lists.some((l) => l.id === op.list) ? s : { ...s, lists: [...s.lists, { id: op.list, name: op.name.trim().slice(0, 60) || 'My list', films: op.film ? [op.film] : [] }] }
    case 'inList': return { ...s, lists: s.lists.map((l) => (l.id === op.list ? { ...l, films: put(l.films, op.film, op.on) } : l)) }
    case 'renameList': return { ...s, lists: s.lists.map((l) => (l.id === op.list ? { ...l, name: op.name.trim().slice(0, 60) || l.name } : l)) }
    case 'dropList': return { ...s, lists: s.lists.filter((l) => l.id !== op.list) }
    case 'merge': return merge(s, op.library)
    case 'name': return { ...s, name: op.name.slice(0, 24) }
  }
}

/** Reads a change that came over the network. Null when it is not one. */
export function readOp(v: unknown): Op | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const id = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 64
  const text = (x: unknown): x is string => typeof x === 'string' && x.length <= 200
  const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0
  switch (o.do) {
    case 'like': case 'dislike': case 'later': return id(o.film) && typeof o.on === 'boolean' ? { do: o.do, film: o.film, on: o.on } : null
    case 'progress': return id(o.film) && num(o.at) && num(o.seconds) && num(o.length) ? { do: 'progress', film: o.film, at: o.at, seconds: o.seconds, length: o.length } : null
    case 'forget': return id(o.film) ? { do: 'forget', film: o.film } : null
    case 'forgetAll': return num(o.at) ? { do: 'forgetAll', at: o.at } : null
    case 'newList': return id(o.list) && text(o.name) ? { do: 'newList', list: o.list, name: o.name, ...(id(o.film) ? { film: o.film } : {}) } : null
    case 'inList': return id(o.list) && id(o.film) && typeof o.on === 'boolean' ? { do: 'inList', list: o.list, film: o.film, on: o.on } : null
    case 'renameList': return id(o.list) && text(o.name) ? { do: 'renameList', list: o.list, name: o.name } : null
    case 'dropList': return id(o.list) ? { do: 'dropList', list: o.list } : null
    case 'merge': return o.library && typeof o.library === 'object' ? { do: 'merge', library: tidy(o.library) } : null
    case 'name': return text(o.name) ? { do: 'name', name: o.name } : null
    default: return null
  }
}
/** Started, but not finished. The last few minutes are usually credits. */
export const unfinished = (s: Saved): Saved['history'] => s.history.filter((h) => h.seconds > 20 && h.length > 0 && h.seconds < h.length * 0.94)
