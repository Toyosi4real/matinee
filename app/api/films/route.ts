import { cards, tree } from '@/lib/catalogue'

export const dynamic = 'force-static'
export const GET = (): Response => Response.json({ films: cards, tree })
