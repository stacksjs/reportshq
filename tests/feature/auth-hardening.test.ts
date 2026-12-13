import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { db, migrateAuthTables, runDatabaseMigration } from '@stacksjs/database'
import { featureTest } from '@stacksjs/testing'

const stamp = Date.now()
const email = `hardening-${stamp}@reportshq.test`
const password = 'a-long-enough-passphrase'

async function cleanup() {
  const rows = await db.unsafe(`SELECT id FROM users WHERE email = $1`, [email]) as Array<{ id: number }>
  for (const row of rows) {
    await db.unsafe(`DELETE FROM oauth_access_tokens WHERE user_id = $1`, [row.id])
    await db.unsafe(`DELETE FROM users WHERE id = $1`, [row.id])
  }
}

beforeAll(async () => {
  await migrateAuthTables()
  await runDatabaseMigration()
  await migrateAuthTables()
  await cleanup()
  const res = await featureTest().post('/api/auth/register', { name: 'Hardening Tester', email, password })
  expect(res.status).toBe(200)
})

afterAll(cleanup)

describe('auth hardening (forgot, reset, same-origin)', () => {
  test('POST /api/auth/forgot answers uniformly without revealing account existence', async () => {
    const missing = await featureTest().post('/api/auth/forgot', { email: `nobody-${stamp}@reportshq.test` })
    expect(missing.status).toBe(200)
    const missingBody = await missing.json() as { message?: string }

    const invalid = await featureTest().post('/api/auth/forgot', { email: 'not-an-email' })
    expect(invalid.status).toBe(200)
    const invalidBody = await invalid.json() as { message?: string }

    expect(missingBody.message).toBe(invalidBody.message)
  })

  test('POST /api/auth/reset enforces 10..255 password bounds and rejects whitespace', async () => {
    const tooShort = await featureTest().post('/api/auth/reset', { email, token: 'tok', password: 'short' })
    expect(tooShort.status).toBe(422)

    const spaces = await featureTest().post('/api/auth/reset', { email, token: 'tok', password: '            ' })
    expect(spaces.status).toBe(422)

    const tooLong = await featureTest().post('/api/auth/reset', { email, token: 'tok', password: 'x'.repeat(256) })
    expect(tooLong.status).toBe(422)

    const badToken = await featureTest().post('/api/auth/reset', { email, token: 'bogus-token', password: 'a-valid-new-passphrase' })
    expect(badToken.status).toBe(422)
  })

  test('authenticated .skipCsrf() routes reject cross-origin requests', async () => {
    const res = await featureTest()
      .withHeaders({ Origin: 'https://evil.example' })
      .post('/api/auth/logout', {})
    expect(res.status).toBe(403)
  })
})

describe('reports API runtime checks', () => {
  test('refuses unauthenticated callers and serves schema/draft/csv to authorized callers', async () => {
    const unauth = await featureTest().get('/api/reports/schema')
    expect(unauth.status).toBe(401)

    const rows = await db.unsafe(`SELECT id FROM users WHERE email = $1`, [email]) as Array<{ id: number }>
    const user = { id: Number(rows[0]!.id), email, role: 'admin' }

    const schemaRes = await featureTest().actingAs(user).get('/api/reports/schema')
    expect(schemaRes.status).toBe(200)
    const schemaBody = await schemaRes.json() as { models?: unknown[], grains?: string[] }
    expect(Array.isArray(schemaBody.models)).toBeTrue()
    expect(Array.isArray(schemaBody.grains)).toBeTrue()

    const draftRes = await featureTest().actingAs(user).get('/api/reports/accounts/draft')
    expect(draftRes.status).toBe(200)
    const draftBody = await draftRes.json() as { report?: { slug?: string }, blocks?: unknown[] }
    expect(draftBody.report?.slug).toBe('accounts')
    expect(Array.isArray(draftBody.blocks)).toBeTrue()

    const csvRes = await featureTest().actingAs(user).get('/api/reports/accounts/download/csv')
    expect(csvRes.status).toBe(200)
    expect(csvRes.headers.get('content-type') ?? '').toContain('text/csv')

    // Read-only report store does not mount POST write endpoints.
    const writeRes = await featureTest().actingAs(user).post('/api/reports/accounts/blocks', { kind: 'note' })
    expect([404, 405]).toContain(writeRes.status)
  })
})
