import { catalogue } from '@/lib/catalogue'

/** Browsers refuse subtitles from another website, so they pass through here. Only addresses from our own catalogue are fetched. */
export async function GET(request: Request): Promise<Response> {
  const p = new URL(request.url).searchParams
  const track = catalogue().filmById.get(p.get('film') ?? '')?.video.subtitles.find((s) => s.lang === p.get('lang'))
  if (!track) return new Response('There are no subtitles in this language', { status: 404 })
  const answer = await fetch(track.src, { headers: { 'User-Agent': 'matinee/1.0 (open source film player)' }, signal: AbortSignal.timeout(15_000), next: { revalidate: 86400 } }).catch(() => null)
  const text = answer?.ok ? await answer.text() : ''
  if (!text.trimStart().startsWith('WEBVTT')) return new Response('The subtitles could not be loaded', { status: 502 })
  return new Response(text, { headers: { 'Content-Type': 'text/vtt; charset=utf-8', 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' } })
}
