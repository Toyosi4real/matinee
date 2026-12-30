/** The beginning of a text, ending with a whole sentence where one ends far enough in, or else after a whole word. */
export function excerpt(text: string, most: number): string {
  const all = text.replace(/\s+/g, ' ').trim()
  if (all.length <= most) return all
  const part = all.slice(0, most + 1)
  // "F. W. Murnau" and "Mrs. Miniver" are not the ends of sentences, so the word before the full stop has to be a real one.
  const sentence = [...part.matchAll(/(?<=[\p{L}\d)”"]{3})(?<!\bMrs)[.!?] /gu)].at(-1)?.index ?? -1
  if (sentence >= most / 2) return part.slice(0, sentence + 1)
  const word = part.lastIndexOf(' ')
  return `${part.slice(0, word > most / 2 ? word : most - 1).replace(/[\s,;:.–-]+$/, '')}…`
}
/** The same beginning, and everything after it with its paragraphs kept. The rest is empty when the whole text fits. */
export function split(text: string, most: number): [start: string, rest: string] {
  const start = excerpt(text, most)
  // Spaces were tidied in the beginning, so the place where it ends is found by counting letters.
  const taken = start.replace(/…$/, '').replace(/\s/g, '').length
  let at = 0
  for (let n = 0; n < taken && at < text.length; at++) if (/\S/.test(text[at]!)) n++
  return [start, text.slice(at).trim()]
}
