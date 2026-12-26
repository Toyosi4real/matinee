import { filmById } from '@/lib/catalogue'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const film = filmById.get((await params).id)
  return film ? Response.json(film, { headers: { 'Cache-Control': 'public, max-age=3600' } }) : Response.json({ error: 'No such film' }, { status: 404 })
}
