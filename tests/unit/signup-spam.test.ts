// Signup spam reached a sibling HQ app: names like "Rekor 70.000 TL bonus!
// https://bit.ly/..." registered against victims' addresses, so the welcome
// email delivered the link. These pin the layers that stop it here.
import { describe, expect, it } from 'bun:test'
import { join } from 'node:path'
import { displayNameProblem } from '@stacksjs/auth'
import { createHoneypot } from '../../resources/functions/honeypot'

const root = join(import.meta.dir, '../..')
const read = (path: string): Promise<string> => Bun.file(join(root, path)).text()

const spamNames = [
  '💰Rekor 70.000 TL bonus! Ucretsiz hesabini ac ve parayi aninda katla! https://bit.ly/4gqgm1l 💰',
  'Free bonus at www.example-casino.ru',
  'claim example.ru/bonus',
]
const realNames = ['Ada Lovelace', 'J.R.R. Tolkien', 'Mary-Jane O\'Neil', 'Zoë Saldaña', 'Glenn Michael Torregosa']

describe('signup spam', () => {
  // The rule is the framework's now: `register()` refuses a name that is a
  // link before it writes anything. The app's own copy of the check is gone,
  // so this pins that the framework's still says no to the names that reached
  // a sibling app, and yes to people. tests/feature/auth.test.ts posts the
  // same names at the route.
  it('spots a link in a name and leaves real names alone', () => {
    for (const name of spamNames) expect(displayNameProblem(name)).toBe('link')
    for (const name of realNames) expect(displayNameProblem(name)).toBeNull()
  })

  it('reports the trap value and time-on-form the honeypot middleware reads', () => {
    let clock = 1_000
    const honeypot = createHoneypot(() => clock)
    clock += 4_500
    expect(honeypot.fields()).toEqual({ _hp: '', _renderedMs: 4_500 })
    honeypot.set('http://spam.example')
    expect(honeypot.fields()._hp).toBe('http://spam.example')
    honeypot.set(42)
    expect(honeypot.fields()._hp).toBe('')
  })

  // Plain `honeypot`: the feature suite posts here without the page's fields.
  it('guards POST /api/auth/register with the honeypot, the password floor and a rate limit, and registers the aliases', async () => {
    const routes = await read('routes/auth.ts')
    expect(routes).toContain('route.post(\'/register\', \'Actions/Auth/RegisterAction\').middleware(\'honeypot\').middleware(\'signup-guard\')')
    expect(routes).toMatch(/route\.post\('\/register'[^\n]*\.rateLimit\(\d+, 'minute'\)/)
    const aliases = await read('app/Middleware.ts')
    expect(aliases).toContain('\'honeypot\': \'Honeypot\'')
    expect(aliases).toContain('\'signup-guard\': \'SignupGuard\'')
  })

  it('sends the trap and timing fields from the signup page', async () => {
    const page = await read('resources/views/register.stx')
    expect(page).toContain('from \'../functions/honeypot\'')
    expect(page).not.toContain('storage/framework/defaults')
    expect(page).toContain('...honeypot.fields()')
    expect(page).toContain('@input="honeypot.set($event.target.value)"')
  })
})
