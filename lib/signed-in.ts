import { cookies } from 'next/headers'
import { COOKIE } from './account-api.ts'
import type { Account } from './account-rules.ts'
import { whose } from './accounts.ts'

/** Who asked for this page. The password's hash stays behind: what is given to a page can end up in the browser. */
export async function signedIn(): Promise<Account | null> {
  const found = whose((await cookies()).get(COOKIE)?.value)
  return found && { id: found.account.id, name: found.account.name, email: found.account.email }
}
