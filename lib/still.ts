import { createHash } from 'node:crypto'
import { moment } from './film.ts'

export const WIDTHS = [330, 500, 960, 1280]

/** The address of one frame of a film on Wikimedia Commons, which renders a still for any second. */
export function stillUrl(file: string, seconds: number, width: number): string {
  const name = file.replaceAll(' ', '_')
  const hash = createHash('md5').update(name).digest('hex')
  const safe = encodeURIComponent(name)
  // Commons shortens the last part when the file name is very long.
  const last = Buffer.byteLength(name) > 160 ? 'thumbnail.jpg' : `${safe}.jpg`
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${hash[0]}/${hash.slice(0, 2)}/${safe}/${width}px-seek%3D${seconds}-${last}`
}

/**
 * Whether a still is one the site shows. Every card, poster and player uses the same frame of a film, so that frame in the
 * four widths is all that is ever fetched and kept. Without this, anybody could ask for every second of every film and
 * fill the disk a frame at a time, with Wikimedia paying for each one.
 */
export const isOurStill = (seconds: number, second: number, width: number): boolean => WIDTHS.includes(width) && second === moment(seconds)
