import type { Card } from './film.ts'

/** Films without artwork get a poster of our own: ground, ink and a second ink, chosen by what kind of film it is. */
const INKS: Record<string, [ground: string, ink: string, second: string]> = {
  horror: ['#12100f', '#f2e9dc', '#e0402b'], comedy: ['#f3c13a', '#2a0b10', '#c8372d'], romance: ['#e9a3a0', '#3a0a14', '#fff3e6'], crime: ['#1c1f24', '#e9e4d8', '#e3b23c'],
  'mystery-and-thriller': ['#20342f', '#ece6d3', '#e58c3a'], 'science-fiction': ['#c9dcd3', '#12282a', '#dc4a2c'], fantasy: ['#24476b', '#f7ecd2', '#f3c13a'], adventure: ['#d9743a', '#25100a', '#f9e9c9'],
  action: ['#c8372d', '#fff1df', '#1b0c0d'], western: ['#d3a968', '#33180c', '#a3371f'], war: ['#575a45', '#f0ead6', '#e3a93c'], 'history-and-biography': ['#7b2331', '#f6e3c5', '#e3b23c'],
  'music-and-dance': ['#f4d9c6', '#7a1430', '#e0672f'], animation: ['#59a6a0', '#10262b', '#fbe7a1'], documentary: ['#e6e2d8', '#1e1b19', '#c8372d'], family: ['#8cb7d6', '#142b40', '#fbe7a1'],
  sport: ['#2f6b4f', '#f4efdc', '#f3c13a'], experimental: ['#efe9df', '#111111', '#2d56c4'], drama: ['#a94a3a', '#fbeadb', '#2a0b10'],
}
const ORDER = ['animation', 'horror', 'western', 'science-fiction', 'fantasy', 'experimental', 'sport', 'war', 'music-and-dance', 'documentary', 'crime', 'mystery-and-thriller', 'adventure', 'comedy', 'romance', 'history-and-biography', 'family', 'action', 'drama']
export const inks = (f: Pick<Card, 'genres'>): [string, string, string] => INKS[ORDER.find((g) => f.genres.includes(g)) ?? 'documentary']!

const SMALL = /^(the|a|an|of|and|in|to|on|at|for|or|by|from|with|is|de|la|le|der|die|das)$/i
/** Breaks a title into lines of similar weight. Each line is then set as wide as the poster. A title too long for six lines ends in an ellipsis. */
export function lines(title: string): string[] {
  const words = title.split(/\s+/).filter(Boolean)
  const target = Math.max(6, Math.min(13, Math.ceil(title.length / Math.min(5, Math.max(1, Math.round(title.length / 9))))))
  const out: string[] = []
  let line = ''
  words.forEach((w, i) => {
    const next = line ? `${line} ${w}` : w
    if (line && next.length > target && !(SMALL.test(line) && next.length <= target + 4)) { out.push(line); line = w } else line = next
    if (i === words.length - 1) out.push(line)
  })
  return out.length > 6 ? [...out.slice(0, 5), `${out[5]}…`] : out
}
