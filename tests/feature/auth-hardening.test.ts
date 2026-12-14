import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { Auth, generateTwoFactorToken, passwordResets } from '@stacksjs/auth'
import { db, getDatabaseDialect, migrateAuthTables, runDatabaseMigration, sqlHelpers } from '@stacksjs/database'
import { evaluateSameOriginRequest } from '@stacksjs/defaults/app/Middleware/SameOrigin'
import { resetRateLimiters } from '@stacksjs/router'
import { featureTest } from '@stacksjs/testing'
import PruneExpiredAuthState from '../../app/Jobs/PruneExpiredAuthState'
import { requestUser, sessionFrom } from '../../app/Support/session'
import { ADDRESS_LIMIT, checkResetLimits, checkSigninLimits, IDENTIFIER_LIMIT, resetSigninLimits } from '../../app/Support/signin-limits'

const stamp = Date.now()
const email = `hardening-${stamp}@reportshq.test`
const resetEmail = `hardening-reset-${stamp}@reportshq.test`
const twoFaEmail = `hardening-2fa-${stamp}@reportshq.test`
const password = 'a-long-enough-passphrase'

async function cleanup() {
  const sql = sqlHelpers(getDatabaseDialect())
  for (const addr of [email, resetEmail, twoFaEmail]) {
    const rows = await db.unsafe(`SELECT id FROM users WHERE email = ${sql.param(1)}`, [addr]) as Array<{ id: number }>
    for (const row of rows) {
      for (const table of ['activities', 'licenses', 'oauth_access_tokens', 'oauth_refresh_tokens', 'two_factor_challenges', 'two_factor_recovery_codes']) {
        try {
          await db.unsafe(`DELETE FROM ${table} WHERE user_id = ${sql.param(1)}`, [row.id])
        }
        catch {
          // Table may not exist on every driver.
        }
      }
      try {
        await db.unsafe(`DELETE FROM users WHERE id = ${sql.param(1)}`, [row.id])
      }
      catch {
        // Ignore FK constraints from unrelated tables in shared test DB.
      }
    }
    try {
      await db.unsafe(`DELETE FROM password_resets WHERE email = ${sql.param(1)}`, [addr])
    }
    catch {
      // Ignore if table not present.
    }
  }
  try {
    await db.unsafe(`DELETE FROM hq_connect_codes WHERE app LIKE ${sql.param(1)}`, [`prune-test-${stamp}%`])
    await db.unsafe(`DELETE FROM password_resets WHERE email LIKE ${sql.param(1)}`, [`prune-reset-${stamp}%`])
  }
  catch {
    // Ignore cleanup errors.
  }
}

beforeAll(async () => {
  await migrateAuthTables()
  await runDatabaseMigration()
  await migrateAuthTables()
  await cleanup()
  resetRateLimiters()
  const res = await featureTest().post('/api/auth/register', { name: 'Hardening Tester', email, password })
  expect(res.status).toBe(200)
})

afterAll(cleanup)

describe('auth hardening (forgot, reset, same-origin)', () => {
  test('POST /api/auth/forgot answers uniformly with no-store headers and enforces rate limits', async () => {
    resetRateLimiters()
    try {
      const missing = await featureTest().post('/api/auth/forgot', { email: `nobody-${stamp}@reportshq.test` })
      expect(missing.status).toBe(200)
      expect(missing.headers.get('cache-control')).toBe('private, no-store')
      const missingBody = await missing.json() as { message?: string }

      const invalid = await featureTest().post('/api/auth/forgot', { email: 'not-an-email' })
      expect(invalid.status).toBe(200)
      const invalidBody = await invalid.json() as { message?: string }

      expect(missingBody.message).toBe(invalidBody.message)

      // Route-level rate limit is 3/minute on /forgot; exceeding it returns 429.
      const throttleEmail = `forgot-rl-${stamp}@reportshq.test`
      const statuses: number[] = []
      for (let i = 0; i < 4; i++) {
        const r = await featureTest().post('/api/auth/forgot', { email: throttleEmail })
        statuses.push(r.status)
      }
      expect(statuses).toContain(429)
    }
    finally {
      resetRateLimiters()
    }
  })

  test('POST /api/auth/reset enforces 10..255 password bounds, rejects whitespace, and sets no-store', async () => {
    resetRateLimiters()
    const tooShort = await featureTest().post('/api/auth/reset', { email, token: 'tok', password: 'short' })
    expect(tooShort.status).toBe(422)
    expect(tooShort.headers.get('cache-control')).toBe('private, no-store')

    const spaces = await featureTest().post('/api/auth/reset', { email, token: 'tok', password: '            ' })
    expect(spaces.status).toBe(422)

    const tooLong = await featureTest().post('/api/auth/reset', { email, token: 'tok', password: 'x'.repeat(256) })
    expect(tooLong.status).toBe(422)

    const badToken = await featureTest().post('/api/auth/reset', { email, token: 'bogus-token', password: 'a-valid-new-passphrase' })
    expect(badToken.status).toBe(422)
  })

  test('POST /api/auth/reset happy path resets password and per-email reset limiter blocks brute force', async () => {
    resetRateLimiters()
    const reg = await featureTest().post('/api/auth/register', { name: 'Reset User', email: resetEmail, password })
    expect(reg.status).toBe(200)

    let token = ''
    const sent = await passwordResets(resetEmail).sendEmail({
      deliver: async (delivery: { token: string }) => {
        token = delivery.token
      },
    })
    expect(sent).toBeTrue()
    expect(token.length).toBeGreaterThan(20)
    const newPassword = 'brand-new-strong-passphrase'

    const resetRes = await featureTest().post('/api/auth/reset', { email: resetEmail, token, password: newPassword })
    expect(resetRes.status).toBe(200)
    expect(resetRes.headers.get('cache-control')).toBe('private, no-store')
    const resetBody = await resetRes.json() as { reset?: boolean }
    expect(resetBody.reset).toBeTrue()

    // Old password no longer works; new password succeeds.
    const oldLogin = await featureTest().post('/api/auth/login', { email: resetEmail, password })
    expect(oldLogin.status).toBe(401)
    const newLogin = await featureTest().post('/api/auth/login', { email: resetEmail, password: newPassword })
    expect(newLogin.status).toBe(200)

    // Per-email reset limit trips after IDENTIFIER_LIMIT attempts even from distinct IPs.
    const target = `reset-rl-${stamp}@reportshq.test`
    for (let i = 0; i < IDENTIFIER_LIMIT; i++)
      expect((await checkResetLimits(target, `10.10.0.${i + 1}`)).ok).toBeTrue()
    expect((await checkResetLimits(target, '10.10.0.99')).ok).toBeFalse()
  })

  test('authenticated .skipCsrf() routes reject cross-origin requests and fail closed on bare cookie requests', async () => {
    const res = await featureTest()
      .withHeaders({ Origin: 'https://evil.example' })
      .post('/api/auth/logout', {})
    expect(res.status).toBe(403)

    // A browser request carrying cookies with no Origin, Referer, or Sec-Fetch-Site must fail closed.
    const bareCookieReq = new Request('https://reportshq.org/api/auth/logout', {
      method: 'POST',
      headers: { Cookie: 'auth-token=fake-token' },
    })
    expect(evaluateSameOriginRequest(bareCookieReq).allowed).toBeFalse()

    // Same-origin HQ connect approve rejects cross-origin browser cookie POSTs.
    const rows = await db.unsafe(`SELECT id FROM users WHERE email = ${sqlHelpers(getDatabaseDialect()).param(1)}`, [email]) as Array<{ id: number }>
    const issued = await Auth.createToken({ id: Number(rows[0]!.id), email, name: 'Hardening Tester' } as any, 'hq-cross-origin-test')
    const rawToken = typeof issued === 'string' ? issued : (issued as { plainTextToken?: string, token?: string }).plainTextToken ?? (issued as { token?: string }).token ?? ''
    const hqCross = await featureTest()
      .withHeaders({ Cookie: `auth-token=${encodeURIComponent(rawToken)}`, Origin: 'https://evil.example' })
      .post('/api/cli/connect/fake-code/approve', { confirm: 'ABCD-1234' })
    expect(hqCross.status).toBe(403)
  })

  test('checkSigninLimits checks IP before email so a throttled IP cannot lock out a victim email', async () => {
    const attackerIp = `198.51.100.${stamp % 200 + 1}`
    const victimEmail = `victim-${stamp}@reportshq.test`
    const cleanIp = `203.0.113.${stamp % 200 + 1}`

    try {
      // Exhaust attacker IP budget on throwaway emails.
      for (let i = 0; i < ADDRESS_LIMIT; i++)
        await checkSigninLimits(`noise-${i}-${stamp}@reportshq.test`, attackerIp)

      // Attacker IP is now throttled when targeting victimEmail.
      const blocked = await checkSigninLimits(victimEmail, attackerIp)
      expect(blocked.ok).toBeFalse()

      // Victim signing in from their own IP still has their full email budget intact.
      const victimAllowed = await checkSigninLimits(victimEmail, cleanIp)
      expect(victimAllowed.ok).toBeTrue()
    }
    finally {
      await resetSigninLimits(victimEmail, cleanIp)
      await resetSigninLimits(victimEmail, attackerIp)
    }
  })
})

describe('2FA HTTP endpoints (setup, enable, recovery login, disable)', () => {
  test('enrolls TOTP, logs in with a recovery code, and disables 2FA over HTTP', async () => {
    resetRateLimiters()
    const reg = await featureTest().post('/api/auth/register', { name: 'TwoFA User', email: twoFaEmail, password })
    expect(reg.status).toBe(200)

    const sql = sqlHelpers(getDatabaseDialect())
    const rows = await db.unsafe(`SELECT id FROM users WHERE email = ${sql.param(1)}`, [twoFaEmail]) as Array<{ id: number }>
    const user = { id: Number(rows[0]!.id), email: twoFaEmail }

    // 1. Generate 2FA secret
    const genRes = await featureTest().actingAs(user).post('/api/auth/generate-two-factor-secret', {})
    expect(genRes.status).toBe(200)
    const genBody = await genRes.json() as { secret?: string, qrCodeUrl?: string }
    expect(typeof genBody.secret).toBe('string')
    expect(genBody.secret!.length).toBeGreaterThan(8)

    // 2. Enable 2FA using a live TOTP token from that secret
    const code = await generateTwoFactorToken(genBody.secret!)
    const enableRes = await featureTest().actingAs(user).post('/api/auth/enable-two-factor', {
      secret: genBody.secret,
      code,
    })
    expect(enableRes.status).toBe(200)
    const enableBody = await enableRes.json() as { enabled?: boolean, recoveryCodes?: string[] }
    expect(enableBody.enabled).toBeTrue()
    expect(Array.isArray(enableBody.recoveryCodes)).toBeTrue()
    expect(enableBody.recoveryCodes!.length).toBeGreaterThan(0)

    // 3. Login triggers 2FA challenge; verify with a recovery code
    const loginRes = await featureTest().post('/api/auth/login', { email: twoFaEmail, password })
    expect(loginRes.status).toBe(200)
    const loginBody = await loginRes.json() as { requires_two_factor?: boolean, challenge_token?: string }
    expect(loginBody.requires_two_factor).toBeTrue()
    expect(typeof loginBody.challenge_token).toBe('string')

    const recoveryCode = enableBody.recoveryCodes![0]!
    const verifyRes = await featureTest().post('/api/auth/verify-two-factor-login', {
      challenge_token: loginBody.challenge_token,
      code: recoveryCode,
    })
    expect(verifyRes.status).toBe(200)

    // 4. Disable 2FA (requires current password confirmation)
    const disableRes = await featureTest().actingAs(user).post('/api/auth/disable-two-factor', { password })
    expect(disableRes.status).toBe(200)
  })
})

describe('session role preservation and PruneExpiredAuthState job', () => {
  test('sessionFrom() preserves role, roles, and email_verified_at from authenticated user', async () => {
    const sql = sqlHelpers(getDatabaseDialect())
    const rows = await db.unsafe(`SELECT id FROM users WHERE email = ${sql.param(1)}`, [email]) as Array<{ id: number }>
    const userId = Number(rows[0]!.id)
    const issued = await Auth.createToken({ id: userId, email, name: 'Hardening Tester' } as any, 'session-role-test')
    const rawToken = typeof issued === 'string' ? issued : (issued as { plainTextToken?: string, token?: string }).plainTextToken ?? (issued as { token?: string }).token ?? ''
    expect(rawToken.length).toBeGreaterThan(10)

    const session = await sessionFrom({ 'auth-token': rawToken })
    expect(session.user).not.toBeNull()
    expect(session.user?.id).toBe(userId)

    // requestUser() preserves role, roles, and email_verified_at on authenticated requests.
    const resolved = requestUser({
      _authenticatedUser: {
        id: userId,
        email,
        role: 'admin',
        roles: ['admin', 'staff'],
        email_verified_at: '2026-08-01T00:00:00Z',
      },
    })
    expect(resolved?.role).toBe('admin')
    expect(resolved?.roles).toEqual(['admin', 'staff'])
    expect(resolved?.email_verified_at).toBe('2026-08-01T00:00:00Z')
  })

  test('PruneExpiredAuthState deletes expired connect codes and password resets while preserving active ones', async () => {
    const sql = sqlHelpers(getDatabaseDialect())
    const now = Date.now()
    const expiredApp = `prune-test-${stamp}-expired`
    const activeApp = `prune-test-${stamp}-active`
    const expiredHash = `hash-expired-${stamp}`
    const activeHash = `hash-active-${stamp}`

    await db.unsafe(
      `INSERT INTO hq_connect_codes (code_hash, app, status, failed_attempts, expires_at) VALUES (${sql.param(1)}, ${sql.param(2)}, ${sql.param(3)}, ${sql.param(4)}, ${sql.param(5)})`,
      [expiredHash, expiredApp, 'pending', 0, now - 60_000],
    )
    await db.unsafe(
      `INSERT INTO hq_connect_codes (code_hash, app, status, failed_attempts, expires_at) VALUES (${sql.param(1)}, ${sql.param(2)}, ${sql.param(3)}, ${sql.param(4)}, ${sql.param(5)})`,
      [activeHash, activeApp, 'pending', 0, now + 600_000],
    )

    const expiredReset = `prune-reset-${stamp}-expired@reportshq.test`
    const activeReset = `prune-reset-${stamp}-active@reportshq.test`
    const twoDaysAgo = new Date(now - 48 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ')
    const nowIso = new Date(now).toISOString().slice(0, 19).replace('T', ' ')
    await db.unsafe(
      `INSERT INTO password_resets (email, token, created_at) VALUES (${sql.param(1)}, ${sql.param(2)}, ${sql.param(3)})`,
      [expiredReset, `tok-exp-${stamp}`, twoDaysAgo],
    )
    await db.unsafe(
      `INSERT INTO password_resets (email, token, created_at) VALUES (${sql.param(1)}, ${sql.param(2)}, ${sql.param(3)})`,
      [activeReset, `tok-act-${stamp}`, nowIso],
    )

    await PruneExpiredAuthState.handle()

    const remainingCodes = await db.unsafe(
      `SELECT app FROM hq_connect_codes WHERE app LIKE ${sql.param(1)}`,
      [`prune-test-${stamp}%`],
    ) as Array<{ app: string }>
    expect(remainingCodes.map(r => r.app)).toEqual([activeApp])

    const remainingResets = await db.unsafe(
      `SELECT email FROM password_resets WHERE email LIKE ${sql.param(1)}`,
      [`prune-reset-${stamp}%`],
    ) as Array<{ email: string }>
    expect(remainingResets.map(r => r.email)).toEqual([activeReset])
  })
})

describe('reports API runtime checks', () => {
  test('refuses unauthenticated callers, enforces ReportsAccess in production, and sets security headers', async () => {
    const unauth = await featureTest().get('/api/reports/schema')
    expect(unauth.status).toBe(401)

    const sql = sqlHelpers(getDatabaseDialect())
    const rows = await db.unsafe(`SELECT id FROM users WHERE email = ${sql.param(1)}`, [email]) as Array<{ id: number }>
    const adminUser = { id: Number(rows[0]!.id), email, role: 'admin' }
    const regularUser = { id: Number(rows[0]!.id), email: `customer-${stamp}@example.com`, role: 'member' }

    // Non-staff user is refused with 403 in production mode.
    const prevEnv = process.env.APP_ENV
    const prevStaff = process.env.REPORTSHQ_STAFF_EMAILS
    process.env.APP_ENV = 'production'
    process.env.REPORTSHQ_STAFF_EMAILS = ''
    try {
      const forbidden = await featureTest().actingAs(regularUser).get('/api/reports/schema')
      expect(forbidden.status).toBe(403)
    }
    finally {
      if (prevEnv === undefined) delete process.env.APP_ENV
      else process.env.APP_ENV = prevEnv
      if (prevStaff === undefined) delete process.env.REPORTSHQ_STAFF_EMAILS
      else process.env.REPORTSHQ_STAFF_EMAILS = prevStaff
    }

    const schemaRes = await featureTest().actingAs(adminUser).get('/api/reports/schema')
    expect(schemaRes.status).toBe(200)
    expect(schemaRes.headers.get('cache-control')).toBe('private, no-store')
    expect(schemaRes.headers.get('x-content-type-options')).toBe('nosniff')
    const schemaBody = await schemaRes.json() as { models?: unknown[], grains?: string[] }
    expect(Array.isArray(schemaBody.models)).toBeTrue()
    expect(Array.isArray(schemaBody.grains)).toBeTrue()

    const draftRes = await featureTest().actingAs(adminUser).get('/api/reports/accounts/draft')
    expect(draftRes.status).toBe(200)
    const draftBody = await draftRes.json() as { report?: { slug?: string }, blocks?: unknown[] }
    expect(draftBody.report?.slug).toBe('accounts')
    expect(Array.isArray(draftBody.blocks)).toBeTrue()

    const csvRes = await featureTest().actingAs(adminUser).get('/api/reports/accounts/download/csv')
    expect(csvRes.status).toBe(200)
    expect(csvRes.headers.get('content-type') ?? '').toContain('text/csv')
    expect(csvRes.headers.get('cache-control')).toBe('private, no-store')
    expect(csvRes.headers.get('x-content-type-options')).toBe('nosniff')

    // Read-only report store does not mount POST write endpoints.
    const writeRes = await featureTest().actingAs(adminUser).post('/api/reports/accounts/blocks', { kind: 'note' })
    expect([404, 405]).toContain(writeRes.status)
  })
})
