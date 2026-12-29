import { createHash } from 'node:crypto'
import { catalogue, tree } from '@/lib/catalogue'

export const dynamic = 'force-dynamic'

/**
 * The whole catalogue as small cards. It is the same answer for everybody until the owner hides or restores a film,
 * so it is put together once and a browser that already has it is told so instead of being sent it again.
 */
let ready: { of: object; body: string; tag: string } | undefined
export function GET(request: Request): Response {
  const { curation, cards } = catalogue()
  if (ready?.of !== curation) {
    const body = JSON.stringify({ films: cards, tree })
    ready = { of: curation, body, tag: `"${createHash('sha256').update(body).digest('base64url').slice(0, 22)}"` }
  }
  const headers = { ETag: ready.tag, 'Cache-Control': 'no-cache' }
  if (request.headers.get('if-none-match') === ready.tag) return new Response(null, { status: 304, headers })
  return new Response(ready.body, { headers: { ...headers, 'Content-Type': 'application/json' } })
}
