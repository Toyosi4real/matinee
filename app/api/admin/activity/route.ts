import { activity } from '@/lib/activity'
import { answer, refuse } from '@/lib/admin-auth'

export function GET(request: Request): Response {
  return refuse(request) ?? answer({ entries: activity(200) })
}
