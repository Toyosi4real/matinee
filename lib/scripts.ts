import fs from 'node:fs'
import path from 'node:path'
import { films } from './catalogue.ts'
import type { Script } from './scenes.ts'

/** The subtitles of every film that has them, most celebrated film first. Read once, the first time somebody searches. */
let all: Map<string, Script> | undefined
export function scripts(): Map<string, Script> {
  if (!all) {
    let raw: Record<string, Script> = {}
    try { raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', 'scenes.json'), 'utf8')) as Record<string, Script> } catch { /* scene search is simply empty without the file */ }
    all = new Map(films.filter((f) => raw[f.id]).map((f) => [f.id, raw[f.id]!]))
  }
  return all
}
