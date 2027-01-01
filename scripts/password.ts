/** Gives an account a new password: npm run password -- ann@example.com. For whoever runs the site, because Matinee sends no email. */
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { passwordProblem, tidyEmail } from '../lib/account-rules.ts'
import { byEmail, closeAccounts, setPassword } from '../lib/accounts.ts'
import { hashPassword } from '../lib/passwords.ts'

const stop = (text: string): never => { console.error(text); process.exit(1) }
const email = tidyEmail(process.argv[2])
if (!email) stop('Say which account: npm run password -- ann@example.com')
const account = byEmail(email) ?? stop(`There is no account with the address ${email}.`)
// What is typed is not shown, and it is asked for here rather than on the command line, which the computer remembers.
process.stderr.write(`New password for ${email}: `)
const quiet = new Writable({ write: (_part, _how, done) => done() })
const lines = createInterface({ input: process.stdin, output: quiet, terminal: process.stdin.isTTY === true })
const password = await new Promise<string>((done) => { lines.once('line', done); lines.once('close', () => done('')) })
lines.close()
process.stderr.write('\n')
const problem = passwordProblem(password)
if (problem) stop(problem)
if (!setPassword(account.id, account.password, await hashPassword(password), true)) stop('The password was changed somewhere else just now. Try again.')
closeAccounts()
console.log('Done. The account has been signed out everywhere, and opens with the new password.')
