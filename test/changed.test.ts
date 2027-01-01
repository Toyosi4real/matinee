import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { newest } from '../lib/changed.ts'

test('a build is known to be old by the newest file it was made from', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'matinee-changed-'))
  const put = (name: string, day: number): void => { const file = path.join(dir, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, 'x'); fs.utimesSync(file, day, day) }
  const calm = (...names: string[]): void => { for (const n of names) fs.utimesSync(path.join(dir, n), 1, 1) }
  put('app/page.tsx', 100); put('app/film/page.tsx', 300); put('settings', 200)
  calm('app', 'app/film')
  const at = (...names: string[]): number => newest(names.map((n) => path.join(dir, n)))
  assert.equal(at('app', 'settings'), 300_000)
  assert.equal(at('settings', 'not there'), 200_000)
  assert.equal(at('not there'), 0)
  fs.rmSync(dir, { recursive: true })
})
