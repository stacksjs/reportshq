import { describe, expect, test } from 'bun:test'
import { defineValidator } from '@stacksjs/validation'
import { validateActionPayload } from '@stacksjs/router/action-validation'
import { checkInput } from '../../app/Support/action-input'

// No module mocks here: CI's Postgres job runs every file in one process, and
// a mock.module stub of the rate limiter or router leaks into later suites.
async function check(validations: Record<string, unknown>, data: Record<string, unknown>) {
  return validateActionPayload(data, validations as never)
}

describe('AccountEmail', () => {
  test('trims and lowercases', async () => {
    const result = await check({ email: 'AccountEmail' }, { email: '  Ada@Example.COM ' })
    expect(result.valid).toBe(true)
    expect(result.validated.email).toBe('ada@example.com')
  })

  test('refuses blank, @-less and omitted addresses', async () => {
    for (const data of [{ email: '' }, { email: '   ' }, { email: 'nope' }, {}])
      expect((await check({ email: 'AccountEmail' }, data)).errors.email).toEqual(['Enter the email address on your account.'])
  })

  test('stays as loose as the check it replaced', async () => {
    for (const value of ['a@b', '@', 'x@y.z', ' A@B ', 'no-at', '', null, undefined, 42]) {
      const old = String(value ?? '').trim().toLowerCase()
      expect(`${String(value)} ${(await check({ email: 'AccountEmail' }, { email: value })).valid}`)
        .toBe(`${String(value)} ${!!old && old.includes('@')}`)
    }
  })
})

describe('checkInput', () => {
  test('a validator that throws propagates, so the route answers 500', async () => {
    const broken = defineValidator({ name: 'Broken', validate: () => { throw new Error('database unavailable') } })
    await expect(checkInput({ x: 'y' }, { x: { validator: broken } } as never)).rejects.toThrow('database unavailable')
  })
})
