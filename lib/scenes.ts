/** Finding a film by something said in it. The lines come from the films' own subtitles. */
export type Line = [seconds: number, text: string]
export interface Script { lang: string; lines: Line[] }
export interface Scene { film: string; seconds: number; text: string; before: string; after: string; exact: boolean }

export const plain = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** A script's lines made plain, with a space at each end so that whole words can be looked for. Worked out once per script: doing it for all 116,000 lines was most of the time every search took. */
const flats = new WeakMap<Script, { lines: string[]; whole: string }>()
function flatOf(script: Script): { lines: string[]; whole: string } {
  let flat = flats.get(script)
  if (!flat) { const lines = script.lines.map(([, text]) => ` ${plain(text)} `); flat = { lines, whole: lines.join('') }; flats.set(script, flat) }
  return flat
}

/**
 * Lines that contain every word asked for. A sentence is often split over two subtitles, so each line is also read together
 * with the one after it. The words in the same order score highest. At most `each` moments per film, so one film cannot fill the page.
 */
export function findScenes(scripts: Iterable<[string, Script]>, query: string, { most = 24, each = 3 }: { most?: number; each?: number } = {}): Scene[] {
  const phrase = plain(query)
  const words = [...new Set(phrase.split(' ').filter((w) => w.length > 1))]
  if (words.length === 0 || phrase.length < 3) return []
  const needles = words.map((w) => ` ${w}`)
  const found: (Scene & { score: number })[] = []
  for (const [film, script] of scripts) {
    const { lines: flat, whole } = flatOf(script)
    // A film that never says one of the words cannot have the moment, so its lines need not be read.
    if (!needles.every((n) => whole.includes(n))) continue
    const mine: (Scene & { score: number })[] = []
    for (let i = 0; i < flat.length; i++) {
      const one = flat[i]!
      let here = 0
      for (const n of needles) if (one.includes(n)) here++
      if (here === 0) continue
      const inOne = here === needles.length
      // The line and the next are only read together when this one has some of the words but not all of them.
      const next = flat[i + 1]
      if (!inOne && !(next && needles.every((n) => one.includes(n) || next.includes(n)))) continue
      const two = inOne ? one : one + next!.slice(1)
      const exact = (inOne ? one : two).includes(` ${phrase}`)
      const joined = !inOne
      const last = mine.at(-1)
      if (last && script.lines[i]![0] - last.seconds < 8) continue // the same moment, found twice
      mine.push({
        film, seconds: Math.max(0, script.lines[i]![0] - 2), exact, score: (exact ? 4 : 1) + (inOne ? 1 : 0) + Math.min(1, words.length / 6),
        text: joined ? `${script.lines[i]![1]} ${script.lines[i + 1]![1]}` : script.lines[i]![1],
        before: script.lines[i - 1]?.[1] ?? '', after: script.lines[i + (joined ? 2 : 1)]?.[1] ?? '',
      })
    }
    found.push(...mine.sort((a, b) => b.score - a.score || a.seconds - b.seconds).slice(0, each))
  }
  return found.sort((a, b) => b.score - a.score).slice(0, most).map(({ score: _, ...scene }) => scene)
}

/** The quote cut into pieces, so the words that were asked for can be marked. */
export function marked(text: string, query: string): { text: string; hit: boolean }[] {
  const words = plain(query).split(' ').filter((w) => w.length > 1)
  if (words.length === 0) return [{ text, hit: false }]
  return text.split(/([\p{L}\p{N}'’]+)/u).filter(Boolean).map((piece) => ({ text: piece, hit: words.some((w) => plain(piece).startsWith(w)) }))
}
