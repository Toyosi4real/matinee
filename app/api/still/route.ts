import fs from 'node:fs/promises'
import path from 'node:path'
import { catalogue } from '@/lib/catalogue'
import { stillUrl, WIDTHS } from '@/lib/still'

/**
 * Stills come from Wikimedia, which needs a second or two to make one the first time and limits how fast they may be asked for.
 * So this never makes a page wait: it answers at once with the still if it is on disk, or with an empty picture while the still
 * is fetched in the background, one at a time. The card shows its drawn poster in the meantime and asks again shortly.
 */
const SHIPPED = path.join(process.cwd(), 'data', 'stills')
const CACHE = path.join(process.cwd(), '.stills')
const GAP = 300
const MAX_WAITING = 400
const EMPTY = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')

const waiting = new Map<string, string>()
let working = false
let restUntil = 0
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

async function work(): Promise<void> {
  if (working) return
  working = true
  try {
    while (waiting.size > 0) {
      if (Date.now() < restUntil) { waiting.clear(); break }
      // Newest first: what was asked for last is what is on screen now.
      const [name, url] = [...waiting].at(-1)!
      const answer = await fetch(url, { headers: { 'User-Agent': 'matinee/1.0 (open source film player)' }, signal: AbortSignal.timeout(20_000) }).catch(() => null)
      waiting.delete(name)
      if (answer?.status === 429) restUntil = Date.now() + Math.min(120, Number(answer.headers.get('retry-after')) || 30) * 1000
      if (answer?.ok && answer.headers.get('content-type')?.startsWith('image/jpeg')) {
        const image = Buffer.from(await answer.arrayBuffer())
        await fs.mkdir(CACHE, { recursive: true }).then(() => fs.writeFile(path.join(CACHE, name), image)).catch(() => undefined)
      }
      await sleep(GAP)
    }
  } finally { working = false }
}

const read = (file: string): Promise<Buffer | null> => fs.readFile(file).catch(() => null)

export async function GET(request: Request): Promise<Response> {
  const p = new URL(request.url).searchParams
  const film = catalogue().filmById.get(p.get('film') ?? '')
  const width = Number(p.get('w'))
  const second = Math.trunc(Number(p.get('t')))
  if (!film || !WIDTHS.includes(width) || !(second >= 0 && second <= film.video.seconds)) return new Response('No such still', { status: 404 })
  const name = (w: number): string => `${film.id}-${second}-${w}.jpg`
  const exact = (await read(path.join(SHIPPED, name(width)))) ?? (await read(path.join(CACHE, name(width))))
  if (exact) return new Response(new Uint8Array(exact), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } })
  if (waiting.size < MAX_WAITING && Date.now() >= restUntil) { waiting.delete(name(width)); waiting.set(name(width), stillUrl(film.video.file, second, width)); void work() }
  // Another size of the same frame is better than none while the right one is on its way.
  for (const w of WIDTHS.filter((x) => x !== width).sort((a, b) => Math.abs(a - width) - Math.abs(b - width))) {
    const near = (await read(path.join(SHIPPED, name(w)))) ?? (await read(path.join(CACHE, name(w))))
    if (near) return new Response(new Uint8Array(near), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' } })
  }
  return new Response(new Uint8Array(EMPTY), { headers: { 'Content-Type': 'image/gif', 'Cache-Control': 'no-store', 'X-Still': 'coming' } })
}
