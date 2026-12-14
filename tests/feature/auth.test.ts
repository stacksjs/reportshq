/**
 * Signing in, signing up, signing out.
 *
 * The only unauthenticated surface in the product, which makes it the only one
 * worth attacking. Two properties matter more than the happy path and are the
 * reason most of these tests exist: it must not become a way to find out who
 * has an account, and it must not accept unlimited guesses.
 *
 * Register, login, the two-factor step and logout are the framework's actions
 * (routes/auth.ts). Nothing here imports one: every test goes through the
 * router, so it proves what this app contributes to them, which is the session
 * policy in config/auth.ts, the two middleware in front, and the routes.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { Auth, authCookieName, enableTwoFactor, generateTwoFactorRecoveryCodes, generateTwoFactorSecret, generateTwoFactorToken } from '@stacksjs/auth'
import { db, migrateAuthTables, runDatabaseMigration } from '@stacksjs/database'
import { confirmationCode } from '@stacksjs/hq/service'
import { resetRateLimiters } from '@stacksjs/router'
import { featureTest } from '@stacksjs/testing'
import { resetConnectLimit } from '../../app/Support/connect-limits'
import { IDENTIFIER_LIMIT, checkSigninLimits, resetSigninLimits } from '../../app/Support/signin-limits'

const stamp = Date.now()
const email = `auth-${stamp}@reportshq.test`
const password = 'a-long-enough-passphrase'

const WEEK_SECONDS = 7 * 24 * 60 * 60
const MONTH_SECONDS = 30 * 24 * 60 * 60

interface Answer {
  status: number
  headers?: { get?: (name: string) => string | null }
  json: () => Promise<unknown>
}

async function userId(address: string): Promise<number> {
  const rows = await db.unsafe(`SELECT id FROM users WHERE email = $1`, [address]) as Array<{ id: number }>
  return Number(rows[0]?.id ?? 0)
}

async function cleanup(): Promise<void> {
  const rows = await db.unsafe(`SELECT id FROM users WHERE email LIKE $1`, [`%-${stamp}@reportshq.test`]) as Array<{ id: number }>
  for (const row of rows) {
    for (const table of ['licenses', 'oauth_refresh_tokens', 'oauth_access_tokens', 'two_factor_challenges', 'two_factor_recovery_codes']) {
      try {
        await db.unsafe(`DELETE FROM ${table} WHERE user_id = $1`, [row.id])
      }
      catch {
        // Not every one of these has a user_id column on every driver; the
        // user row is what matters.
      }
    }
    await db.unsafe(`DELETE FROM users WHERE id = $1`, [row.id])
  }
}

beforeAll(async () => {
  await migrateAuthTables()
  await runDatabaseMigration()
  await migrateAuthTables()
  await cleanup()
})
afterAll(cleanup)

/**
 * A fresh allowance on the register route.
 *
 * It takes ten a minute from one address, and this file is one address asking
 * more often than that. The limit itself is the router's and is not what is
 * being tested here; that the route carries one is pinned in
 * tests/unit/signup-spam.test.ts.
 */
function freshRegisterAllowance(): void {
  resetRateLimiters()
}

/** The whole Set-Cookie value for the session, if the response wrote one. */
function sessionCookie(res: Answer): string {
  const raw = res.headers?.get?.('set-cookie') ?? ''
  return raw.includes(`${authCookieName()}=`) ? raw : ''
}

/** `auth-token=<token>`, the part a browser sends back. */
function cookiePair(res: Answer): string {
  return sessionCookie(res).split(';')[0] ?? ''
}

function maxAge(res: Answer): number {
  return Number(/Max-Age=(\d+)/.exec(sessionCookie(res))?.[1] ?? Number.NaN)
}

/** Seconds from now until the newest token row for this account expires. */
async function tokenLifetime(address: string): Promise<number> {
  const rows = await db.unsafe(
    `SELECT expires_at FROM oauth_access_tokens WHERE user_id = $1 ORDER BY id DESC LIMIT 1`,
    [await userId(address)],
  ) as Array<{ expires_at: string }>
  const stored = String(rows[0]?.expires_at ?? '')
  const at = new Date(stored.includes('T') ? stored : `${stored.replace(' ', 'T')}Z`).getTime()
  return Math.round((at - Date.now()) / 1000)
}

/** Within a minute of the lifetime: issuance and this check are not one instant. */
function near(seconds: number, lifetime: number): boolean {
  return Math.abs(seconds - lifetime) <= 60
}

function signIn(body: Record<string, unknown>): Promise<Answer> {
  return featureTest().post('/api/auth/login', body) as Promise<Answer>
}

describe('POST /api/auth/register', () => {
  // Requests from other tests share this address and can exhaust the quota
  // before a validation case reaches the handler.
  beforeEach(freshRegisterAllowance)

  let registered: Answer | undefined
  let registeredBody: Record<string, unknown> | undefined

  async function ensureRegistered(): Promise<Answer> {
    if (!registered) {
      registered = await featureTest().post('/api/auth/register', { name: 'Auth Tester', email, password }) as Answer
      registeredBody = await registered.json() as Record<string, unknown>
    }
    return registered
  }

  test('creates the account and opens a session', async () => {
    const res = await ensureRegistered()
    expect(res.status).toBe(200)
    expect(sessionCookie(res)).toContain(`${authCookieName()}=`)
  })

  test('the session cookie is auth-token, HttpOnly, SameSite=Lax, site-wide', async () => {
    const cookie = sessionCookie(await ensureRegistered())
    expect(authCookieName()).toBe('auth-token')
    expect(cookie.startsWith('auth-token=')).toBeTrue()
    // The session credential must never be reachable from a page script: this
    // app's own guard once depended on reading it, and the fix was to stop.
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Path=/')
    expect(cookie).not.toContain('Domain=')
    // The suite runs as a local environment, where the app is plain http.
    // tests/unit/browser-session.test.ts covers the production side.
    expect(cookie).not.toContain('Secure')
  })

  test('the session lasts a week, in the cookie and in the token row alike', async () => {
    // Signing up has no "keep me signed in" box, so it is the baseline.
    expect(near(maxAge(await ensureRegistered()), WEEK_SECONDS)).toBeTrue()
    expect(near(await tokenLifetime(email), WEEK_SECONDS)).toBeTrue()
  })

  test('the cookie it wrote is one the rest of the app reads', async () => {
    const token = decodeURIComponent(cookiePair(await ensureRegistered()).split('=')[1] ?? '')
    const found = await Auth.getUserFromToken(token) as { id?: number } | null
    expect(Number(found?.id)).toBe(await userId(email))
  })

  test('hands the browser no refresh token', async () => {
    await ensureRegistered()
    expect(registeredBody?.refresh_token).toBeUndefined()
  })

  test('the account is real', async () => {
    await ensureRegistered()
    const row = (await db.unsafe(`SELECT name FROM users WHERE email = $1`, [email]))?.[0] as { name: string }
    expect(row?.name).toBe('Auth Tester')
  })

  test('the password is not stored as given', async () => {
    await ensureRegistered()
    const row = (await db.unsafe(`SELECT password FROM users WHERE email = $1`, [email]))?.[0] as { password: string }
    expect(row.password).not.toBe(password)
    expect(row.password.length).toBeGreaterThan(20)
  })

  test('the email is stored lowercased, so sign-in finds the same row', async () => {
    const mixed = `Mixed-${stamp}@ReportsHQ.test`
    const res = await featureTest().post('/api/auth/register', { name: 'Mixed Case', email: mixed, password })
    expect(res.status).toBe(200)
    expect(await userId(mixed.toLowerCase())).toBeGreaterThan(0)
  })

  test('a second account with the same email is refused without saying why', async () => {
    const res = await featureTest().post('/api/auth/register', { name: 'Impostor', email, password }) as Answer
    // Not a 409 and not "that email is taken": that answer is a way to test
    // whether an address has an account here. Sign-in refuses in one voice for
    // the same reason.
    expect(res.status).toBe(422)
    expect(sessionCookie(res)).toBe('')
    expect(String((await res.json() as { message?: string }).message ?? '')).not.toContain('already')
  })

  test('a password under ten characters is refused, says the rule, and writes nothing', async () => {
    // Nine is the case the middleware exists for: the framework's own floor is
    // eight, so without the guard this one would be accepted.
    for (const [index, short] of ['nine char', 'ninechars', 'short'].entries()) {
      const address = `short${index}-${stamp}@reportshq.test`
      const res = await featureTest().post('/api/auth/register', { name: 'Short', email: address, password: short }) as Answer

      expect(res.status).toBe(422)
      expect(String((await res.json() as { message?: string }).message ?? '')).toContain('10 characters')
      expect(sessionCookie(res)).toBe('')
      expect(await userId(address)).toBe(0)
    }
  })

  test('missing fields are refused', async () => {
    const res = await featureTest().post('/api/auth/register', { email: `nope-${stamp}@reportshq.test` })
    expect(res.status).toBe(422)
    expect(await userId(`nope-${stamp}@reportshq.test`)).toBe(0)
  })

  test('something that is not an email is refused', async () => {
    const res = await featureTest().post('/api/auth/register', { name: 'Not Email', email: 'not-an-email', password })
    expect(res.status).toBe(422)
  })

  test('a name carrying a link is refused before anything is written', async () => {
    // Signup spam: a victim's address registered under a name that is an
    // advert, so that any mail greeting the account delivers it.
    const names = [
      '💰Rekor 70.000 TL bonus! Ucretsiz hesabini ac ve parayi aninda katla! https://bit.ly/4gqgm1l 💰',
      'Free bonus at www.example-casino.ru',
      'claim example.ru/bonus',
    ]
    for (const [index, name] of names.entries()) {
      const address = `spam${index}-${stamp}@reportshq.test`
      const res = await featureTest().post('/api/auth/register', { name, email: address, password }) as Answer

      expect(res.status).toBe(422)
      expect(sessionCookie(res)).toBe('')
      expect(await userId(address)).toBe(0)
    }
  })

  test('a filled trap field is refused', async () => {
    const address = `trap-${stamp}@reportshq.test`
    const res = await featureTest().post('/api/auth/register', { name: 'Trap Filler', email: address, password, _hp: 'http://spam.example', _renderedMs: 9000 })
    expect(res.status).toBe(422)
    expect(await userId(address)).toBe(0)
  })

  test('no welcome email is wired to it', async () => {
    // Registering sends nothing today. The framework's action dispatches
    // `user:registered`; app/Events.ts says why nothing listens.
    const events = (await import('../../app/Events')).default as Record<string, unknown>
    expect(events['user:registered']).toBeUndefined()
  })
})

describe('POST /api/auth/login', () => {
  beforeAll(async () => {
    const existing = await db.unsafe(`SELECT id FROM users WHERE email = $1`, [email]) as Array<{ id: number }>
    if (!existing.length) {
      const reg = await featureTest().post('/api/auth/register', { name: 'Auth Tester', email, password })
      expect(reg.status).toBe(200)
    }
    await resetSigninLimits(email, 'unknown')
  })

  test('the right password opens a week-long session', async () => {
    const res = await signIn({ email, password })

    expect(res.status).toBe(200)
    expect(sessionCookie(res)).toContain('HttpOnly')
    expect(sessionCookie(res)).toContain('SameSite=Lax')
    expect(near(maxAge(res), WEEK_SECONDS)).toBeTrue()
    expect(near(await tokenLifetime(email), WEEK_SECONDS)).toBeTrue()
    expect((await res.json() as Record<string, unknown>).refresh_token).toBeUndefined()
  })

  test('"Keep me signed in" makes it 30 days, in the cookie and in the token row alike', async () => {
    const res = await signIn({ email, password, remember: true })

    expect(res.status).toBe(200)
    expect(near(maxAge(res), MONTH_SECONDS)).toBeTrue()
    expect(near(await tokenLifetime(email), MONTH_SECONDS)).toBeTrue()
  })

  test('an unchecked box is the week, not the month', async () => {
    const res = await signIn({ email, password, remember: false })
    expect(near(maxAge(res), WEEK_SECONDS)).toBeTrue()
  })

  test('the email is not case sensitive', async () => {
    // Somebody's phone capitalises the first letter. That is not a different
    // account and should not read as a wrong password.
    const res = await signIn({ email: email.toUpperCase(), password })
    expect(res.status).toBe(200)
  })

  test('a wrong password is refused without a session', async () => {
    const res = await signIn({ email, password: 'not-the-passphrase' })

    expect(res.status).toBe(401)
    expect(sessionCookie(res)).toBe('')
  })

  test('an unknown account is refused in exactly the same words', async () => {
    // The important one. A different message, or a different status, turns this
    // endpoint into a way to test whether an address has an account here, which
    // for a business analytics product is a list of somebody's customers.
    const wrong = await signIn({ email, password: 'not-the-passphrase' })
    const unknown = await signIn({ email: `ghost-${stamp}@reportshq.test`, password })

    expect(unknown.status).toBe(wrong.status)
    expect((await unknown.json() as { message: string }).message).toBe((await wrong.json() as { message: string }).message)
  })

  test('the refusal does not repeat the email back', async () => {
    const res = await signIn({ email, password: 'wrong' })
    expect(String((await res.json() as { message?: string }).message ?? '')).not.toContain(email)
  })

  test('a short password is not told it is too short', async () => {
    // The ten-character rule is for setting a password. Applied to signing in
    // it would lock out whoever set theirs under an older rule.
    const res = await signIn({ email, password: 'short' })
    expect(res.status).toBe(401)
  })
})

describe('POST /api/auth/login, behind the sign-in limits', () => {
  const target = `limited-${stamp}@reportshq.test`
  const address = '203.0.113.77'
  const from = { 'X-Forwarded-For': address }

  beforeAll(() => resetSigninLimits(target, address))
  afterAll(() => resetSigninLimits(target, address))

  test('stops answering after the allowance, with a Retry-After', async () => {
    for (let attempt = 0; attempt < IDENTIFIER_LIMIT; attempt++) {
      const res = await featureTest().withHeaders(from).post('/api/auth/login', { email: target, password: 'not-the-passphrase' })
      expect(res.status).toBe(401)
    }

    const refused = await featureTest().withHeaders(from).post('/api/auth/login', { email: target, password: 'not-the-passphrase' }) as Answer
    expect(refused.status).toBe(429)
    expect(Number(refused.headers?.get?.('retry-after'))).toBeGreaterThan(0)
    expect((await refused.json() as { message?: string }).message).toBe('Too many attempts. Try again in a moment.')
  })

  test('counts the address however the email is capitalised', async () => {
    const res = await featureTest().withHeaders(from).post('/api/auth/login', { email: ` ${target.toUpperCase()} `, password: 'not-the-passphrase' })
    expect(res.status).toBe(429)
  })

  test('another account is not locked out by it', async () => {
    const res = await signIn({ email: `ghost-${stamp}@reportshq.test`, password })
    expect(res.status).toBe(401)
  })
})

describe('sign-in rate limits', () => {
  const address = '203.0.113.9'
  const target = `counted-${stamp}@reportshq.test`

  beforeAll(async () => {
    await resetSigninLimits(target, address)
  })

  afterAll(async () => {
    await resetSigninLimits(target, address)
  })

  test('allows a reasonable number of attempts and then stops', async () => {
    for (let attempt = 0; attempt < IDENTIFIER_LIMIT; attempt++)
      expect((await checkSigninLimits(target, address)).ok).toBeTrue()

    const refused = await checkSigninLimits(target, address)
    expect(refused.ok).toBeFalse()
    expect(refused.retryAfter).toBeGreaterThan(0)
  })

  test('another account is unaffected by one account being locked', async () => {
    // Otherwise anybody could lock anybody else out by guessing at their email.
    const other = `bystander-${stamp}@reportshq.test`
    try {
      expect((await checkSigninLimits(other, '198.51.100.4')).ok).toBeTrue()
    }
    finally {
      await resetSigninLimits(other, '198.51.100.4')
    }
  })

  test('the limit is charged whether or not the guess was right', async () => {
    // Charging only failures lets an attacker probe forever as long as they
    // occasionally guess right, and leaks which guesses were close.
    const probe = `probe-${stamp}@reportshq.test`
    try {
      for (let attempt = 0; attempt < IDENTIFIER_LIMIT; attempt++)
        await checkSigninLimits(probe, '198.51.100.5')

      expect((await checkSigninLimits(probe, '198.51.100.5')).ok).toBeFalse()
    }
    finally {
      await resetSigninLimits(probe, '198.51.100.5')
    }
  })
})

describe('POST /api/auth/verify-two-factor-login', () => {
  const account = `twofa-${stamp}@reportshq.test`
  // An authenticator code is good once per 30 second step and turning 2FA on
  // spends the current one, so each sign-in below presents a recovery code,
  // which the same action accepts and which is also single use.
  let codes: string[] = []
  const nextCode = (): string => codes.shift() ?? ''

  beforeAll(async () => {
    freshRegisterAllowance()
    const res = await featureTest().post('/api/auth/register', { name: 'Two Factor', email: account, password })
    expect(res.status).toBe(200)
    const secret = generateTwoFactorSecret()
    expect(await enableTwoFactor(await userId(account), secret, await generateTwoFactorToken(secret))).toBeTrue()
    codes = await generateTwoFactorRecoveryCodes(await userId(account))
    expect(codes.length).toBeGreaterThan(3)
    await resetSigninLimits(account, 'unknown')
  })

  test('the password alone opens no session, only a challenge', async () => {
    const res = await signIn({ email: account, password })
    const body = await res.json() as { requires_two_factor?: boolean, challenge_token?: string, access_token?: string }

    // 200, like a completed sign-in. The sign-in page tells them apart by the
    // body, which is why it reads the body before it goes anywhere.
    expect(res.status).toBe(200)
    expect(body.requires_two_factor).toBeTrue()
    expect(String(body.challenge_token ?? '')).not.toBe('')
    expect(body.access_token).toBeUndefined()
    expect(sessionCookie(res)).toBe('')
  })

  test('the code completes it, and keeps the 30 days chosen at step one', async () => {
    const first = await (await signIn({ email: account, password, remember: true })).json() as { challenge_token: string }
    const res = await featureTest().post('/api/auth/verify-two-factor-login', {
      challenge_token: first.challenge_token,
      code: nextCode(),
    }) as Answer

    expect(res.status).toBe(200)
    expect(sessionCookie(res)).toContain('HttpOnly')
    expect(near(maxAge(res), MONTH_SECONDS)).toBeTrue()
    expect(near(await tokenLifetime(account), MONTH_SECONDS)).toBeTrue()
  })

  test('without the box it is the week', async () => {
    const first = await (await signIn({ email: account, password })).json() as { challenge_token: string }
    const res = await featureTest().post('/api/auth/verify-two-factor-login', {
      challenge_token: first.challenge_token,
      code: nextCode(),
    }) as Answer

    expect(res.status).toBe(200)
    expect(near(maxAge(res), WEEK_SECONDS)).toBeTrue()
  })

  test('a wrong code is refused and spends the challenge', async () => {
    const first = await (await signIn({ email: account, password })).json() as { challenge_token: string }
    const wrong = await featureTest().post('/api/auth/verify-two-factor-login', { challenge_token: first.challenge_token, code: '000000' }) as Answer
    expect(wrong.status).toBe(401)
    expect(sessionCookie(wrong)).toBe('')

    // The right code afterwards does not rescue it: start again from sign-in.
    const retry = await featureTest().post('/api/auth/verify-two-factor-login', {
      challenge_token: first.challenge_token,
      code: nextCode(),
    }) as Answer
    expect(retry.status).toBe(401)
    expect(sessionCookie(retry)).toBe('')
  })

  test('a challenge nobody was issued is refused', async () => {
    const res = await featureTest().post('/api/auth/verify-two-factor-login', { challenge_token: 'not-a-challenge', code: '123456' })
    expect(res.status).toBe(401)
  })
})

describe('POST /api/auth/logout', () => {
  beforeAll(() => resetSigninLimits(email, 'unknown'))

  test('clears the session cookie', async () => {
    const res = await featureTest().post('/api/auth/logout', {}) as Answer

    expect(res.status).toBe(200)
    const raw = res.headers?.get?.('set-cookie') ?? ''
    // Max-Age=0 is what actually removes it; an empty value alone leaves a
    // cookie sitting there. Name, path and SameSite have to match the cookie
    // being replaced or the browser keeps both.
    expect(raw).toContain('auth-token=;')
    expect(raw).toContain('Max-Age=0')
    expect(raw).toContain('Path=/')
    expect(raw).toContain('SameSite=Lax')
  })

  test('revokes the token rather than only forgetting it', async () => {
    const signin = await signIn({ email, password })
    const cookie = cookiePair(signin)
    const token = decodeURIComponent(cookie.split('=')[1] ?? '')
    expect(token).not.toBe('')
    expect(await Auth.getUserFromToken(token)).toBeTruthy()

    const res = await featureTest().withHeaders({ Cookie: cookie, Origin: 'http://localhost' }).post('/api/auth/logout', {}) as Answer
    expect(res.status).toBe(200)
    expect(res.headers?.get?.('set-cookie') ?? '').toContain('Max-Age=0')

    // Signing out is what somebody does when a credential may have been
    // copied, so forgetting it locally is not enough.
    expect(await Auth.getUserFromToken(token)).toBeFalsy()
  })

  test('a plain form post is sent to the sign-in page, not shown JSON', async () => {
    const res = await featureTest().withHeaders({ Accept: 'text/html,application/xhtml+xml' }).post('/api/auth/logout', {}) as Answer

    expect(res.status).toBe(303)
    expect(res.headers?.get?.('location')).toBe('/login')
    expect(res.headers?.get?.('set-cookie') ?? '').toContain('Max-Age=0')
  })
})

describe('a session from sign-in, at the connect approve route', () => {
  test('the cookie sign-in wrote is the one approving a connection reads', async () => {
    if (await userId(email) === 0) {
      freshRegisterAllowance()
      const created = await featureTest().post('/api/auth/register', { name: 'Auth Tester', email, password }) as Answer
      expect(created.status).toBe(200)
    }
    await resetSigninLimits(email, 'unknown')
    await resetConnectLimit('start', 'unknown')
    const started = await (await featureTest().post('/api/cli/connect', { app: `signin-${stamp}` })).json() as { code: string, confirmCode: string }
    expect(started.confirmCode).toBe(await confirmationCode(started.code))

    // No session: the page sends this person to sign in, with `next` naming
    // the approve page (tests/unit/connect-return.test.ts).
    const anonymous = await featureTest().post(`/api/cli/connect/${started.code}/approve`, { confirm: started.confirmCode })
    expect(anonymous.status).toBe(401)

    const origin = 'http://localhost'
    const cookie = cookiePair(await signIn({ email, password }))
    await resetConnectLimit('approve', await userId(email))
    const approved = await featureTest().withHeaders({ Cookie: cookie, Origin: origin }).post(`/api/cli/connect/${started.code}/approve`, { confirm: started.confirmCode })
    expect(approved.status).toBe(200)

    // Signed out, the same cookie approves nothing.
    await featureTest().withHeaders({ Cookie: cookie, Origin: origin }).post('/api/auth/logout', {})
    await resetConnectLimit('start', 'unknown')
    const again = await (await featureTest().post('/api/cli/connect', { app: `signedout-${stamp}` })).json() as { code: string, confirmCode: string }
    const refused = await featureTest().withHeaders({ Cookie: cookie, Origin: origin }).post(`/api/cli/connect/${again.code}/approve`, { confirm: again.confirmCode })
    expect(refused.status).toBe(401)
  })
})
