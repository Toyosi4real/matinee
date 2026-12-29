import fs from 'node:fs'
import path from 'node:path'
import { allFilms, catalogue } from './catalogue.ts'
import type { Script } from './scenes.ts'

/** The subtitles of every film that has them, most celebrated film first. Read once, the first time somebody searches. */
let all: Map<string, Script> | undefined
let shown: { of: object; scripts: Map<string, Script> } | undefined
function everything(): Map<string, Script> {
  if (!all) {
    let raw: Record<string, Script> = {}
    try { raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', 'scenes.json'), 'utf8')) as Record<string, Script> } catch { /* scene search is simply empty without the file */ }
    all = new Map(allFilms.filter((f) => raw[f.id]).map((f) => [f.id, raw[f.id]!]))
  }
  return all
}
/** The same, without the films the owner has hidden: a hidden film cannot be found by what is said in it either. */
export function scripts(): Map<string, Script> {
  const { curation, filmById } = catalogue()
  if (shown?.of !== curation) shown = { of: curation, scripts: new Map([...everything()].filter(([id]) => filmById.has(id))) }
  return shown.scripts
}
