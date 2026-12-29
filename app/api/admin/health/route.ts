import { answer, refuse } from '@/lib/admin-auth'
import { healthView } from '@/lib/admin-view'

export function GET(request: Request): Response {
  return refuse(request) ?? answer(healthView())
}
