/** Finding a film by something said in it. The lines come from the films' own subtitles. */
export type Line = [seconds: number, text: string]
export interface Script { lang: string; lines: Line[] }
export interface Scene { film: string; seconds: number; text: string; before: string; after: string; exact: boolean }

export const plain = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** A script's lines made plain, with a space at each end so that whole words can be looked for. Worked out once per script: doing it for all 116,000 lines was most of the time every search took. */
const flats = new WeakMap<Script, string[]>()
function flatOf(script: Script): string[] {
  let flat = flats.get(script)
  if (!flat) { flat = script.lines.map(([, text]) => ` ${plain(text)} `); flats.set(script, flat) }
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
  const found: (Scene & { score: number })[] = []
  for (const [film, script] of scripts) {
    const flat = flatOf(script)
    const mine: (Scene & { score: number })[] = []
    for (let i = 0; i < flat.length; i++) {
      const one = flat[i]!
      const inOne = words.every((w) => one.includes(` ${w}`))
      // The line and the next are only joined when this one has some of the words but not all of them.
      if (!inOne && !words.some((w) => one.includes(` ${w}`))) continue
      const two = inOne ? one : one + (flat[i + 1] ?? '').slice(1)
      if (!inOne && !words.every((w) => two.includes(` ${w}`))) continue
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
