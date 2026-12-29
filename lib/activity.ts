import fs from 'node:fs'
import path from 'node:path'
import { tidy } from './curation.ts'
import { adminDir, writeWhole } from './curation-store.ts'

/** A plain record of what was done in the admin panel and when, newest first. It lives beside the curation file. */
export type Kind = 'access' | 'film' | 'home' | 'room'
export interface Entry { at: number; kind: Kind; what: string }
const KINDS: Kind[] = ['access', 'film', 'home', 'room']
export const KEPT = 500
const file = (): string => path.join(adminDir(), 'activity.json')

export function activity(most = KEPT): Entry[] {
  let list: unknown
  try { list = JSON.parse(fs.readFileSync(file(), 'utf8')) } catch { return [] }
  if (!Array.isArray(list)) return []
  return list.filter((e): e is Entry => e && typeof e === 'object' && Number.isFinite(e.at) && KINDS.includes(e.kind) && typeof e.what === 'string').slice(0, Math.max(0, most))
    .map((e) => ({ at: e.at, kind: e.kind, what: tidy(e.what, 400) }))
}

/** Writes one line in the record. The record is a convenience, so failing to write it never stops the change itself. */
export function record(kind: Kind, what: string, now = Date.now()): void {
  try { writeWhole(file(), `${JSON.stringify([{ at: now, kind, what: tidy(what, 400) }, ...activity(KEPT - 1)], null, 1)}\n`) } catch (e) { console.error('The activity log could not be written:', e) }
}
