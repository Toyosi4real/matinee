import { answer, refuse } from '@/lib/admin-auth'
import { status } from '@/lib/admin-view'

export function GET(request: Request): Response {
  return refuse(request) ?? answer(status())
}
