import { revalidatePath } from 'next/cache'
import { record } from '@/lib/activity'
import { answer, bodyOf, refuse } from '@/lib/admin-auth'
import { curationView } from '@/lib/admin-view'
import { anyFilmById } from '@/lib/catalogue'
import { change } from '@/lib/curation'
import { curation, saveCuration } from '@/lib/curation-store'

export function GET(request: Request): Response {
  return refuse(request) ?? answer(curationView())
}

/** One change to what the site shows. It is checked, saved, written in the log, and the public pages are made again. */
export async function POST(request: Request): Promise<Response> {
  const no = refuse(request, { change: true })
  if (no) return no
  const asked = await bodyOf(request)
  const done = change(curation(), asked, (id) => anyFilmById.get(id)?.title)
  if (!done.ok) return answer({ error: done.error }, 400)
  try { saveCuration(done.next) } catch { return answer({ error: 'The change could not be saved. Check that the server may write to its data folder.' }, 500) }
  const kind = (asked as { do: string }).do
  record(kind === 'hide' || kind === 'restore' ? 'film' : 'home', done.what)
  // Pages that were made ahead of time show the old catalogue until they are made again.
  revalidatePath('/', 'layout')
  return answer({ ...curationView(), what: done.what })
}
