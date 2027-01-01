import { decade, type Card } from './film.ts'
import { THE } from './names.ts'

/**
 * Tonight: a film night planned to the time there is.
 * The viewer says how long they have and what they are in the mood for. The planner chooses free films whose running
 * times, with the pauses between them, come as close to that time as they can without passing it, and puts them in
 * the order of an evening at the pictures: something short first, the main feature last.
 */

/** Forty minutes is where a short ends and a feature begins. */
export const FEATURE = 40 * 60
/** Anything shorter than this is over before the lights are down. */
const SHORTEST = 120
export const SHORTEST_NIGHT = 10
export const LONGEST_NIGHT = 480
export const GAPS = [0, 5, 10, 15] as const
export const SILENT = 'silent'

export const CHOICES = ['genre', 'decade', 'language'] as const
export type Choice = (typeof CHOICES)[number]
export interface Brief {
  /** The time there is, in minutes. */
  minutes: number
  mood: string
  want: Record<Choice, string[]>
  avoid: Record<Choice, string[]>
  /** Minutes of intermission after each feature. */
  gap: number
  seed: number
}
export const emptyBrief = (): Brief => ({ minutes: 150, mood: '', want: { genre: [], decade: [], language: [] }, avoid: { genre: [], decade: [], language: [] }, gap: 10, seed: 1 })

export type Role = 'opener' | 'interlude' | 'feature' | 'main' | 'short'
export interface Slot {
  film: Card; role: Role
  /** Seconds from the start of the night. */
  start: number; end: number
  /** Seconds of pause before the next film. Nothing after the last. */
  pause: number
  why: string
}
export interface Programme {
  slots: Slot[]
  /** Seconds the whole night runs, pauses included, and the seconds left over. Negative when it runs over. */
  total: number; spare: number
}
export type Namer = (group: string, value: string) => string
export interface Options {
  /** Films to leave out because they have been watched. */
  seen?: Iterable<string>
  /** Films that stay whatever else changes. */
  keep?: string[]
  /** Films already turned down. */
  skip?: Iterable<string>
  name?: Namer
  /** Choose exactly one film of this kind to stand beside the kept ones. */
  slot?: 'feature' | 'short'
}

/** The films a plan leaves out: the ones already watched, unless the viewer asks for them, and always the ones marked "not for me". */
export const leftOut = (watched: string[], disliked: string[], seen: boolean): string[] => (seen ? disliked : [...new Set([...watched, ...disliked])])

/** A silent film speaks no language, so "silent" stands in the place of one. */
export const speaks = (f: Pick<Card, 'silent' | 'languages'>): string[] => (f.silent ? [SILENT] : f.languages)
export const has = (f: Card, c: Choice): string[] => (c === 'genre' ? f.genres : c === 'decade' ? [String(decade(f.year))] : speaks(f))
/** Within one group any wanted value will do; every group with a wish must be met; one avoided value rules a film out. */
export const allowed = (f: Card, b: Brief): boolean => f.seconds >= SHORTEST && CHOICES.every((c) => {
  const own = has(f, c)
  return (b.want[c].length === 0 || b.want[c].some((v) => own.includes(v))) && !b.avoid[c].some((v) => own.includes(v))
})

/** The same film and seed always give the same number from 0 to 1, so a programme can be made again from its link. */
export function chance(id: string, seed: number): number {
  let h = (Math.trunc(seed) >>> 0) ^ 0x9e3779b9
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13
  return (h >>> 0) / 4294967296
}
/** How much a film deserves its place, from 0 to about 1: how well known it is, whether it suits the mood (or at least shares
 * a genre with the films that do), and the luck of the seed. */
const worth = (f: Card, b: Brief, near?: Set<string>): number => 0.1 + 0.4 * Math.min(1, Math.log1p(f.fame) / Math.log(61))
  + (b.mood && f.moods.includes(b.mood) ? 0.3 : near && f.genres.some((g) => near.has(g)) ? 0.12 : 0) + (f.genres.length ? 0.05 : 0) + (f.sharp ? 0.03 : 0) + 0.25 * chance(f.id, b.seed)

export interface Piece { seconds: number; feature: boolean; worth: number }
export interface Space {
  /** Seconds to fill. */
  budget: number
  /** Seconds of pause after a feature and after a short. The last film of the night is followed by neither. */
  gap: number; curtain: number
  features: number; shorts: number
  /** A feature is already in the programme, so the night ends on a feature whatever is chosen here. */
  closed?: boolean
  /** How many seconds looser than the tightest fit a better set of films may be. */
  tolerance?: number
  /** Whether so many features and shorts make a night, and how much that shape is liked (a small number beside a worth of 0 to 1). */
  shape?: (features: number, shorts: number) => number | null
}

/**
 * Chooses the pieces that fill the time best. Every way of picking up to `features` features and `shorts` shorts is
 * weighed at once: for each count of each and each total length in seconds, the table keeps the best set that comes to
 * exactly that. The answer is the best set among those within `tolerance` of the tightest fit there is.
 * Returns positions in `pieces`, or nothing when no piece fits. At most 250 pieces, five chosen.
 */
export function fit(pieces: Piece[], space: Space): number[] {
  const { gap, curtain, features: F, shorts: S } = space
  const limit = (f: number): number => Math.floor(space.budget) + (space.closed || f > 0 ? gap : curtain)
  const T = Math.max(limit(0), limit(1)) + 1
  if (T <= 1 || pieces.length > 250 || F + S > 5) return []
  const wide = S + 1
  const best = new Float64Array((F + 1) * wide * T).fill(-1)
  const sets = new Float64Array((F + 1) * wide * T)
  best[0] = 0
  pieces.forEach((p, i) => {
    // A piece takes its own length and the pause after it. The pause after the last film is given back in `limit`.
    const w = Math.ceil(p.seconds) + (p.feature ? gap : curtain)
    if (w >= T) return
    const v = p.worth * p.seconds
    const move = (from: number, to: number): void => {
      for (let t = w, a = from * T, b = to * T + w; t < T; t++, a++, b++) {
        const had = best[a]!
        if (had >= 0 && had + v > best[b]!) { best[b] = had + v; sets[b] = sets[a]! * 256 + i + 1 }
      }
    }
    // Counting down, so the smaller set being added to has not yet met this piece: no piece is used twice.
    if (p.feature) for (let f = F; f >= 1; f--) for (let s = 0; s <= S; s++) move((f - 1) * wide + s, f * wide + s)
    else for (let s = S; s >= 1; s--) for (let f = 0; f <= F; f++) move(f * wide + s - 1, f * wide + s)
  })
  const liked = space.shape ?? (() => 0)
  let tightest = Infinity
  const each = (see: (at: number, slack: number, f: number, s: number, bonus: number) => void): void => {
    for (let f = 0; f <= F; f++) for (let s = 0; s <= S; s++) {
      const bonus = liked(f, s)
      if (f + s === 0 || bonus === null) continue
      const most = limit(f)
      for (let t = 1, at = (f * wide + s) * T + 1; t <= most; t++, at++) if (best[at]! >= 0) see(at, most - t, f, s, bonus)
    }
  }
  each((_, slack) => { if (slack < tightest) tightest = slack })
  if (tightest === Infinity) return []
  const loosest = tightest + (space.tolerance ?? 0)
  let top = -Infinity
  let pick = 0
  let spare = Infinity
  each((at, slack, f, s, bonus) => {
    if (slack > loosest) return
    const filled = limit(f) - slack - f * gap - s * curtain
    const score = best[at]! / filled + bonus
    if (score > top + 1e-9 || (Math.abs(score - top) <= 1e-9 && slack < spare)) { top = score; pick = at; spare = slack }
  })
  const out: number[] = []
  for (let n = sets[pick]!; n > 0; n = Math.floor(n / 256)) out.push((n % 256) - 1)
  return out.reverse()
}

/** How many features and shorts make a night of this length. */
const room = (minutes: number): { features: number; shorts: number } => ({ features: minutes < 40 ? 0 : minutes < 185 ? 1 : minutes < 330 ? 2 : 3, shorts: minutes < 75 ? 4 : 2 })
const pauses = (b: Brief): { gap: number; curtain: number } => ({ gap: b.gap * 60, curtain: Math.min(60, b.gap * 60) })
const isFeature = (f: Card): boolean => f.seconds >= FEATURE
/** The three genres most common among the films of a mood. A short from one of them sits well before such a feature. */
function kin(all: Card[], mood: string): Set<string> {
  const seen = new Map<string, number>()
  if (mood) for (const f of all) if (f.moods.includes(mood)) for (const g of f.genres) seen.set(g, (seen.get(g) ?? 0) + 1)
  return new Set([...seen].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 3).map(([g]) => g))
}

/**
 * Plans the night. Kept films stay; the rest of the time is filled around them. With a mood chosen, the features must
 * suit it whenever at least four that fit do; shorts that suit it are preferred, but any short may open the night.
 */
export function plan(all: Card[], brief: Brief, o: Options = {}): Programme {
  const budget = Math.round(brief.minutes * 60)
  const { gap, curtain } = pauses(brief)
  const byId = new Map(all.map((f) => [f.id, f]))
  // Kept films stay as long as they still fit the time, in the order they were kept.
  const held: Card[] = []
  let taken = 0
  for (const id of o.keep ?? []) {
    const f = byId.get(id)
    if (!f || held.includes(f)) continue
    const more = f.seconds + (isFeature(f) ? gap : curtain)
    const last = isFeature(f) || held.some(isFeature) ? gap : curtain
    if (taken + more - last <= budget) { held.push(f); taken += more }
  }
  const out = new Set([...(o.seen ?? []), ...(o.skip ?? []), ...held.map((f) => f.id)])
  const left = budget - taken
  const open = all.filter((f) => !out.has(f.id) && f.seconds <= left + gap && allowed(f, brief))
  let features = open.filter(isFeature)
  const suited = brief.mood ? features.filter((f) => f.moods.includes(brief.mood)) : []
  if (suited.length >= 4) features = suited
  const near = kin(all, brief.mood)
  const value = new Map(open.map((f) => [f.id, worth(f, brief, near)]))
  const best = (a: Card, b: Card): number => value.get(b.id)! - value.get(a.id)! || (a.id < b.id ? -1 : 1)
  const pool = [...features.sort(best).slice(0, 130), ...open.filter((f) => !isFeature(f)).sort(best).slice(0, 90)]
  const max = room(brief.minutes)
  const heldFeatures = held.filter(isFeature).length
  const heldShorts = held.length - heldFeatures
  const chosen = fit(pool.map((f) => ({ seconds: f.seconds, feature: isFeature(f), worth: value.get(f.id)! })), {
    budget: left, gap, curtain, closed: heldFeatures > 0, tolerance: Math.min(180, Math.max(45, budget * 0.015)),
    features: o.slot ? Number(o.slot === 'feature') : Math.max(0, max.features - heldFeatures),
    shorts: o.slot ? Number(o.slot === 'short') : Math.max(0, Math.min(5 - held.length, max.shorts - heldShorts)),
    shape: (f, s) => {
      const [fs, ss] = [f + heldFeatures, s + heldShorts]
      if (!o.slot && fs > 0 && ss > 2) return null // one or two shorts before a feature is a programme; more is a queue
      return fs > 0 && ss > 0 ? 0.06 : fs > 0 ? 0.04 : 0
    },
  })
  return programme(all, [...held, ...chosen.map((i) => pool[i]!)], brief, o.name)
}

/** Another film for one place in the programme, with every other film staying where it is. Nothing when no other film fits. */
export function swap(all: Card[], brief: Brief, films: string[], out: string, o: Options = {}): Programme | null {
  const gone = all.find((f) => f.id === out)
  if (!gone || !films.includes(out)) return null
  const next = plan(all, brief, { ...o, keep: films.filter((id) => id !== out), skip: [...(o.skip ?? []), out], slot: isFeature(gone) ? 'feature' : 'short' })
  return next.slots.length === films.length ? next : null
}

const ranks = new WeakMap<Card[], Map<string, number>>()
/** Where a film stands among all of them by how well known it is, 1 being the best known. */
const rank = (all: Card[], id: string): number => {
  let known = ranks.get(all)
  if (!known) { known = new Map([...all].sort((a, b) => b.fame - a.fame).map((f, i) => [f.id, i + 1])); ranks.set(all, known) }
  return known.get(id) ?? Infinity
}
const minutesOf = (seconds: number): number => Math.max(1, Math.round(seconds / 60))

/** One line on why a film has its place, made only of what the catalogue knows about it. */
function reason(all: Card[], f: Card, role: Role, at: { place: number; of: number; feature: number; features: number }, brief: Brief, name: Namer): string {
  const short = `${/^(8|11|18)\b/.test(String(minutesOf(f.seconds))) ? 'An' : 'A'} ${minutesOf(f.seconds)}-minute`
  const lead = role === 'opener' ? `${short} opener` : role === 'interlude' ? `${short} interlude`
    : role === 'main' ? (at.features > 1 ? 'The headliner' : 'The main feature') : role === 'feature' ? `The ${['first', 'second', 'third'][at.feature] ?? 'next'} feature`
      : at.of === 1 ? 'The whole programme' : at.place === 0 ? 'Opens the programme' : at.place === at.of - 1 ? 'Closes the programme' : 'Next on the bill'
  const asked = brief.want.genre.find((g) => f.genres.includes(g))
  const shelf = asked ? name('genre', asked) : f.branches[0] ? name('branch', f.branches[0]) : f.genres[0] ? name('genre', f.genres[0]) : ''
  const what = `${/^18/.test(String(f.year)) ? 'an' : 'a'} ${f.year} ${f.silent ? 'silent ' : ''}film`
  const who = f.directors[0] ? ` by ${f.directors[0]}` : f.countries[0] ? ` made in ${THE.test(f.countries[0]) ? 'the ' : ''}${f.countries[0]}` : ''
  const place = rank(all, f.id)
  const step = [10, 25, 50, 100, 200].find((n) => place <= n)
  const known = step ? `among the ${step} best-known films here` : ''
  const mood = brief.mood && f.moods.includes(brief.mood) ? `Fits “${name('mood', brief.mood)}”` : ''
  const more = mood && known ? `${mood} and is ${known}.` : mood ? `${mood}.` : known ? `${known.replace(/^a/, 'A')}.` : ''
  return `${lead}: ${what}${who}${shelf ? `, filed under ${shelf}` : ''}.${more ? ` ${more}` : ''}`
}

/**
 * Puts chosen films in the order of an evening and gives each its times. Shorts open, shortest first; features follow,
 * the best known last. With two features and two shorts, the second short is the interlude between the features.
 */
export function programme(all: Card[], films: Card[], brief: Brief, name: Namer = (_, v) => v): Programme {
  const { gap, curtain } = pauses(brief)
  const features = films.filter(isFeature).sort((a, b) => a.fame - b.fame || a.seconds - b.seconds || (a.id < b.id ? -1 : 1))
  const shorts = films.filter((f) => !isFeature(f)).sort((a, b) => a.seconds - b.seconds || (a.id < b.id ? -1 : 1))
  const between = features.length >= 2 && shorts.length >= 2 ? shorts.pop()! : null
  const order: [Card, Role][] = [
    ...shorts.map((f): [Card, Role] => [f, features.length ? 'opener' : 'short']),
    ...features.flatMap((f, i): [Card, Role][] => [[f, i === features.length - 1 ? 'main' : 'feature'], ...(between && i === 0 ? [[between, 'interlude'] as [Card, Role]] : [])]),
  ]
  let clock = 0
  const slots = order.map(([film, role], i): Slot => {
    const start = clock
    const end = start + film.seconds
    const pause = i === order.length - 1 ? 0 : isFeature(film) ? gap : curtain
    clock = end + pause
    return { film, role, start, end, pause, why: reason(all, film, role, { place: i, of: order.length, feature: features.indexOf(film), features: features.length }, brief, name) }
  })
  const total = slots.at(-1)?.end ?? 0
  return { slots, total, spare: Math.round(brief.minutes * 60) - total }
}

const clockOf = (text: string): number | null => {
  if (/^(midnight|12 ?am)$/.test(text)) return 0
  if (text === 'noon') return 720
  const m = /^(\d{1,2})(?:[:.h](\d{2}))?\s*(am|pm)?$/.exec(text)
  if (!m) return null
  let h = Number(m[1])
  const min = Number(m[2] ?? 0)
  if (m[3]) { if (h < 1 || h > 12) return null; h = (h % 12) + (m[3] === 'pm' ? 12 : 0) }
  return h > 23 || min > 59 ? null : h * 60 + min
}

const NUMBERS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight']

/** Minutes from one minute of the day to the next time the clock shows another. */
export const minutesTo = (until: number, now: number): number => (((until - now) % 1440) + 1440) % 1440

/**
 * Reads what somebody types for the time they have: "2h30", "2 h 30 min", "1.5 hours", "150 min", "90", "2:30",
 * or an hour to be done by: "until 23:15", "by 11pm", "till midnight". `now` is the minute of the day the night starts.
 * A bare number up to 8 is hours, and "2:30" is a length; "21:30" can only be a time of day.
 * An hour from 1 to 12 with no "am" or "pm" is read as written unless that is further off than a night can be long and the
 * other half of the day is not: "by 11", said at nine in the evening, is eleven tonight.
 */
export function parseTime(text: string, now: number): { minutes: number; until: number | null } | null {
  const s = text.trim().toLowerCase().replace(/\s+/g, ' ').replace(/a\.m\.?/, 'am').replace(/p\.m\.?/, 'pm')
    // Said in words: "an hour", "half an hour", "an hour and a half", "two and a half hours".
    .replace(/^half an hour$/, '30 min').replace(/^an? (?=hour)/, '1 ').replace(/^(one|two|three|four|five|six|seven|eight)\b/, (w) => String(NUMBERS.indexOf(w)))
    .replace(/^(\d) hours? and a half$/, '$1.5 hours').replace(/^(\d) and a half hours?$/, '$1.5 hours')
  const length = (minutes: number): { minutes: number; until: null } | null => (Number.isFinite(minutes) && minutes >= SHORTEST_NIGHT ? { minutes: Math.min(LONGEST_NIGHT, Math.round(minutes)), until: null } : null)
  const away = (until: number): number => minutesTo(until, now)
  const by = (text: string): { minutes: number; until: number } | null => {
    let until = clockOf(text)
    if (until === null) return null
    const other = (until + 720) % 1440
    if (/^(?:[1-9]|1[0-2])(?:[:.h]\d{2})?$/.test(text) && away(until) > LONGEST_NIGHT && away(other) >= SHORTEST_NIGHT && away(other) <= LONGEST_NIGHT) until = other
    const minutes = away(until)
    return minutes >= SHORTEST_NIGHT ? { minutes: Math.min(LONGEST_NIGHT, minutes), until } : null
  }
  const named = /^(?:until|till|til|by|before|ends? (?:at|by)|done by) (.+)$/.exec(s)
  if (named) return by(named[1]!)
  if (/(am|pm|midnight|noon)$/.test(s)) return by(s)
  // "21h30" and "21.30" are how much of Europe writes a time of day.
  if (/^(9|1\d|2[0-3])[h.]\d{2}$/.test(s)) return by(s)
  const num = (v: string): number => Number(v.replace(',', '.'))
  let m = /^(\d+(?:[.,]\d+)?) ?(?:h|hr|hrs|hour|hours)(?: ?(?:and )?(\d{1,2}) ?(?:m|min|mins|minute|minutes)?)?$/.exec(s)
  if (m) return length(num(m[1]!) * 60 + Number(m[2] ?? 0))
  m = /^(\d+) ?(?:m|min|mins|minute|minutes)$/.exec(s)
  if (m) return length(Number(m[1]))
  m = /^(\d{1,2}):(\d{2})$/.exec(s)
  if (m) return Number(m[1]) <= 8 && Number(m[2]) < 60 ? length(Number(m[1]) * 60 + Number(m[2])) : by(s)
  m = /^\d+(?:[.,]\d+)?$/.exec(s)
  if (m) return length(num(s) <= 8 ? num(s) * 60 : num(s))
  return null
}

/** Everything a link to a night carries: the wishes, the films it came to, and the ones held in place. */
export interface Night {
  brief: Brief; films: string[]; kept: string[]
  /** The minute of the day to be done by and to start at, when either was given. */
  until: number | null; at: number | null
  /** Films already watched may be chosen. */
  seen: boolean
  /** Which film of the night is on, once the night has started. */
  showing: number | null
}
const KEYS: Record<Choice, [want: string, avoid: string]> = { genre: ['g', 'ng'], decade: ['d', 'nd'], language: ['l', 'nl'] }
const hhmm = (minute: number): string => `${String(Math.floor(minute / 60)).padStart(2, '0')}${String(minute % 60).padStart(2, '0')}`
const minute = (text: string | null): number | null => { const m = /^(\d{2})(\d{2})$/.exec(text ?? ''); return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null }
const ids = (text: string | null): string[] => [...new Set((text ?? '').split('.').filter((id) => /^Q\d{1,12}$/.test(id)))].slice(0, 6)

export function toParams(n: Night): string {
  const p = new URLSearchParams()
  p.set('t', String(n.brief.minutes))
  if (n.until !== null) p.set('u', hhmm(n.until))
  if (n.at !== null) p.set('at', hhmm(n.at))
  if (n.brief.mood) p.set('mood', n.brief.mood)
  for (const c of CHOICES) { for (const v of n.brief.want[c]) p.append(KEYS[c][0], v); for (const v of n.brief.avoid[c]) p.append(KEYS[c][1], v) }
  if (n.brief.gap !== 10) p.set('i', String(n.brief.gap))
  if (n.seen) p.set('seen', '1')
  p.set('seed', String(n.brief.seed))
  if (n.films.length) p.set('f', n.films.join('.'))
  if (n.kept.length) p.set('k', n.kept.join('.'))
  if (n.showing !== null) p.set('n', String(n.showing))
  return p.toString()
}
export function fromParams(p: URLSearchParams): Night {
  const brief = emptyBrief()
  const t = Math.round(Number(p.get('t')))
  if (t >= SHORTEST_NIGHT) brief.minutes = Math.min(LONGEST_NIGHT, t)
  brief.mood = (p.get('mood') ?? '').slice(0, 40)
  const list = (key: string): string[] => [...new Set(p.getAll(key).filter((v) => v.length > 0 && v.length < 60))].slice(0, 30)
  for (const c of CHOICES) { brief.want[c] = list(KEYS[c][0]); brief.avoid[c] = list(KEYS[c][1]).filter((v) => !brief.want[c].includes(v)) }
  const gap = Number(p.get('i') ?? 10)
  if ((GAPS as readonly number[]).includes(gap)) brief.gap = gap
  brief.seed = Math.abs(Math.trunc(Number(p.get('seed')))) % 1e9 || 1
  const films = ids(p.get('f'))
  const showing = /^\d$/.test(p.get('n') ?? '') && Number(p.get('n')) < films.length ? Number(p.get('n')) : null
  return { brief, until: minute(p.get('u')), at: minute(p.get('at')), seen: p.get('seen') === '1', films, kept: ids(p.get('k')).filter((id) => films.includes(id)), showing }
}
