import fs from 'node:fs'
import path from 'node:path'

/** When the newest of these files was changed, in milliseconds. Folders count with everything in them, and what is not there does not count. Only dates are looked at, never what is in a file. */
export function newest(places: string[]): number {
  let last = 0
  for (const place of places) {
    const about = fs.statSync(place, { throwIfNoEntry: false })
    if (!about) continue
    last = Math.max(last, about.mtimeMs)
    if (about.isDirectory()) last = Math.max(last, newest(fs.readdirSync(place).map((name) => path.join(place, name))))
  }
  return last
}
