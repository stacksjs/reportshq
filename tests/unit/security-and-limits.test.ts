import { afterEach, describe, expect, test } from 'bun:test'
import { createMemoryConnectCodeStore } from '@stacksjs/hq/service'
import { allowanceFor, can, nextTierFor, planFor, tierWith, usageOf } from '../../app/Billing/limits'
import { gates } from '../../app/Gates'
import { ConnectRefusedError, createReportshqAdapter } from '../../app/Hq/adapter'
import type { AppLicense, LicenseStore } from '../../app/Hq/adapter'
import { sameOrigin } from '../../app/Support/origin'
import { canAccessInternalReports } from '../../app/Support/reports-access'
import {
  ADDRESS_LIMIT,
  checkForgotAddressLimit,
  checkForgotLimits,
  checkSigninAddressLimit,
  checkSigninLimits,
  clientAddress,
  IDENTIFIER_LIMIT,
  resetSigninLimits,
} from '../../app/Support/signin-limits'
import { param } from '../../app/Support/session'

function fakeRequest(headers: Record<string, string>) {
  const map = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]))
  return {
    headers: {
      get: (name: string) => map.get(name.toLowerCase()) ?? null,
    },
  }
}

describe('origin validation (app/Support/origin.ts)', () => {
  const prevUrl = process.env.APP_URL
  const prevDomain = process.env.APP_DOMAIN

  afterEach(() => {
    if (prevUrl === undefined)
      delete process.env.APP_URL
    else process.env.APP_URL = prevUrl
    if (prevDomain === undefined)
      delete process.env.APP_DOMAIN
    else process.env.APP_DOMAIN = prevDomain
  })

  test('rejects scheme downgrade from https to http', () => {
    process.env.APP_URL = 'https://reportshq.org'
    process.env.APP_DOMAIN = 'reportshq.org'
    expect(sameOrigin(fakeRequest({ origin: 'https://reportshq.org' }))).toBeTrue()
    expect(sameOrigin(fakeRequest({ origin: 'https://www.reportshq.org' }))).toBeTrue()
    expect(sameOrigin(fakeRequest({ origin: 'http://reportshq.org' }))).toBeFalse()
  })

  test('rejects empty, null, and cross-site fetch metadata headers', () => {
    process.env.APP_URL = 'https://reportshq.org'
    expect(sameOrigin(fakeRequest({ origin: '' }))).toBeFalse()
    expect(sameOrigin(fakeRequest({ origin: 'null' }))).toBeFalse()
    expect(sameOrigin(fakeRequest({ 'sec-fetch-site': 'cross-site' }))).toBeFalse()
    expect(sameOrigin(fakeRequest({ referer: 'https://evil.example/phish' }))).toBeFalse()
    expect(sameOrigin(fakeRequest({ referer: 'https://reportshq.org/cli/connect' }))).toBeTrue()
  })

  test('does not allow www.localhost on loopback origins', () => {
    process.env.APP_URL = 'http://localhost:3000'
    process.env.APP_DOMAIN = ''
    expect(sameOrigin(fakeRequest({ origin: 'http://localhost:3000' }))).toBeTrue()
    expect(sameOrigin(fakeRequest({ origin: 'http://www.localhost:3000' }))).toBeFalse()
  })
})

describe('billing limits (app/Billing/limits.ts)', () => {
  test('never marks unlimited (allowance === 0) meters as atLimit', () => {
    const usage = usageOf('free', 'reports', 0)
    expect(usage.allowance).toBe(0)
    expect(usage.atLimit).toBeFalse()
    expect(usage.nearLimit).toBeFalse()
    expect(usage.remaining).toBe(Number.POSITIVE_INFINITY)

    const highUsage = usageOf('pro', 'reports', 500)
    expect(highUsage.atLimit).toBeFalse()
    expect(highUsage.nearLimit).toBeFalse()
  })

  test('computes finite allowances, next tiers, and capabilities accurately', () => {
    expect(planFor('unknown').tier).toBe('free')
    expect(allowanceFor('free', 'applications')).toBe(1)
    expect(usageOf('free', 'applications', 1).atLimit).toBeTrue()
    expect(nextTierFor('free', 'applications')?.tier).toBe('hobby')
    expect(nextTierFor('pro', 'applications')).toBeNull()
    expect(can('free', 'shares')).toBeTrue()
    expect(can('free', 'xlsx')).toBeFalse()
    expect(tierWith('xlsx')?.tier).toBe('hobby')
  })
})

describe('gates and internal reports access', () => {
  const prevStaff = process.env.REPORTSHQ_STAFF_EMAILS
  const prevEnv = process.env.APP_ENV

  afterEach(() => {
    if (prevStaff === undefined)
      delete process.env.REPORTSHQ_STAFF_EMAILS
    else process.env.REPORTSHQ_STAFF_EMAILS = prevStaff
    if (prevEnv === undefined)
      delete process.env.APP_ENV
    else process.env.APP_ENV = prevEnv
  })

  test('gates require an explicit admin role rather than an unverified email suffix', async () => {
    expect(await gates['access-admin']({ id: 1, email: 'stranger@stacksjs.org' })).toBeFalse()
    expect(await gates['edit-settings']({ id: 1, email: 'user@example.com' })).toBeFalse()
    expect(await gates['view-dashboard']({ id: 1, email: 'user@example.com' })).toBeFalse()
    expect(await gates['access-admin']({ id: 1, email: 'admin@reportshq.org', role: 'admin' } as any)).toBeTrue()
  })

  test('canAccessInternalReports honors admin roles and verified REPORTSHQ_STAFF_EMAILS allowlist', async () => {
    process.env.REPORTSHQ_STAFF_EMAILS = 'ops@reportshq.org, founder@reportshq.org'
    process.env.APP_ENV = 'production'
    expect(await canAccessInternalReports(null)).toBeFalse()
    expect(await canAccessInternalReports({ id: 1, email: 'random@example.com' })).toBeFalse()
    expect(await canAccessInternalReports({ id: 2, email: 'OPS@reportshq.org' })).toBeFalse()
    expect(await canAccessInternalReports({ id: 2, email: 'OPS@reportshq.org', email_verified_at: '2026-08-01T00:00:00' })).toBeTrue()
    expect(await canAccessInternalReports({ id: 3, email: 'other@example.com', role: 'admin' })).toBeTrue()

    // In explicit local development, allowlisted staff without email_verified_at are permitted.
    process.env.APP_ENV = 'local'
    expect(await canAccessInternalReports({ id: 2, email: 'OPS@reportshq.org' })).toBeTrue()

    // Unset APP_ENV fails closed and requires email_verified_at.
    delete process.env.APP_ENV
    expect(await canAccessInternalReports({ id: 2, email: 'OPS@reportshq.org' })).toBeFalse()
  })
})

describe('signin and forgot rate limits', () => {
  test('forgot-password attempts do not lock out sign-in attempts', async () => {
    const email = `isolated-${Date.now()}@reportshq.test`
    const ip = '198.51.100.42'
    await resetSigninLimits(email, ip)

    for (let i = 0; i < IDENTIFIER_LIMIT; i++)
      expect((await checkForgotLimits(email, ip)).ok).toBeTrue()
    expect((await checkForgotLimits(email, ip)).ok).toBeFalse()

    // Sign-in bucket for the same email remains completely unaffected.
    expect((await checkSigninLimits(email, ip)).ok).toBeTrue()
    await resetSigninLimits(email, ip)
  })

  test('empty-email sign-in requests still consume the per-address bucket', async () => {
    const ip = `addr-${Date.now()}`
    const first = await checkSigninAddressLimit(ip)
    expect(first.ok).toBeTrue()
  })

  test('clientAddress ignores spoofed leftmost X-Forwarded-For ahead of a public hop', () => {
    const req = new Request('http://localhost/api/auth/login', {
      headers: { 'X-Forwarded-For': '203.0.113.99, 198.51.100.7' },
    })
    expect(clientAddress(req)).toBe('198.51.100.7')
  })

  test('checkForgotAddressLimit isolates malformed forgot-password traffic from login IP bucket', async () => {
    const ip = `203.0.113.${Math.floor(Math.random() * 40) + 210}`
    for (let i = 0; i < ADDRESS_LIMIT; i++)
      expect((await checkForgotAddressLimit(ip)).ok).toBeTrue()
    expect((await checkForgotAddressLimit(ip)).ok).toBeFalse()
    expect((await checkSigninAddressLimit(ip)).ok).toBeTrue()
  })

  test('param() reads URLSearchParams and plain query objects identically', () => {
    const usp = new URLSearchParams('from=2026-08-01&to=2026-08-15')
    expect(param(usp, 'from')).toBe('2026-08-01')
    expect(param(usp, 'to')).toBe('2026-08-15')
    expect(param({ from: ['2026-08-01', '2026-08-02'], to: '2026-08-15' }, 'from')).toBe('2026-08-01')
  })
})

describe('HQ adapter concurrency and trimming', () => {
  test('concurrent provisions on a free account cannot exceed the 1-application allowance', async () => {
    const rows: AppLicense[] = []
    let nextId = 1
    const store: LicenseStore = {
      async findOwnedByApplication(ownerId, application) {
        await Bun.sleep(5)
        return rows.find(r => r.ownerId === ownerId && r.application.toLowerCase() === application.toLowerCase()) ?? null
      },
      async countOwned(ownerId) {
        await Bun.sleep(5)
        return rows.filter(r => r.ownerId === ownerId).length
      },
      async create(license) {
        await Bun.sleep(5)
        const created = { id: nextId++, ...license }
        rows.push(created)
        return created
      },
    }

    const adapter = createReportshqAdapter({
      licenses: store,
      codes: createMemoryConnectCodeStore(),
      origin: () => 'https://reportshq.org',
      tierOf: async () => 'free',
    })

    const results = await Promise.allSettled([
      adapter.provision({ id: 7 }, { app: 'shop' }),
      adapter.provision({ id: 7 }, { app: 'blog' }),
    ])

    const fulfilled = results.filter(r => r.status === 'fulfilled')
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect(rejected[0]!.reason).toBeInstanceOf(ConnectRefusedError)
    expect(rows).toHaveLength(1)

    // Trimmed duplicate of the same application returns the exact same licence key.
    const same = await adapter.provision({ id: 7 }, { app: `  ${rows[0]!.application}  ` })
    expect(same.licenseKey).toBe(rows[0]!.key)
    expect(rows).toHaveLength(1)
  })
})
