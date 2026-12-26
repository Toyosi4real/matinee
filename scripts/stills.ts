/**
 * Makes the starter pack of stills in data/stills, so the best-known films have their picture from the first launch.
 * One request at a time, with a pause, to stay polite to Wikimedia.  Usage: node scripts/stills.ts [how many films]
 */
import fs from 'node:fs'
import path from 'node:path'
import { moment, type Film } from '../lib/film.ts'
import { stillUrl } from '../lib/still.ts'

const root = path.join(import.meta.dirname, '..')
const films = JSON.parse(fs.readFileSync(path.join(root, 'data/films.json'), 'utf8')) as Film[]
const out = path.join(root, 'data/stills')
fs.mkdirSync(out, { recursive: true })
const many = Number(process.argv[2]) || 400
const wanted: [Film, number][] = [
  ...films.filter((f) => f.minutes >= 40 && f.video.height >= 360 && f.summary.length > 140 && !f.note && f.genres.length > 0).slice(0, 30).map((f): [Film, number] => [f, 1280]),
  ...films.slice(0, 24).map((f): [Film, number] => [f, 960]),
  ...films.slice(0, many).map((f): [Film, number] => [f, 500]),
]
let made = 0
for (const [film, width] of wanted) {
  const second = moment(film.video.seconds)
  const file = path.join(out, `${film.id}-${second}-${width}.jpg`)
  if (fs.existsSync(file) || fs.existsSync(path.join(root, '.stills', path.basename(file)))) { if (!fs.existsSync(file)) fs.copyFileSync(path.join(root, '.stills', path.basename(file)), file); continue }
  for (let attempt = 0; attempt < 3; attempt++) {
    const answer = await fetch(stillUrl(film.video.file, second, width), { headers: { 'User-Agent': 'matinee/1.0 (open source film player)' }, signal: AbortSignal.timeout(30_000) }).catch(() => null)
    if (answer?.ok && answer.headers.get('content-type')?.startsWith('image/jpeg')) { fs.writeFileSync(file, Buffer.from(await answer.arrayBuffer())); made++; break }
    if (answer?.status !== 429) break
    await new Promise((r) => setTimeout(r, Math.min(120, Number(answer.headers.get('retry-after')) || 30) * 1000))
  }
  await new Promise((r) => setTimeout(r, 250))
  if (made % 25 === 0) console.log(made, 'made')
}
console.log('Done.', fs.readdirSync(out).length, 'stills in the pack')
