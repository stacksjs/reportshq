import { afterAll, describe, expect, mock, test } from 'bun:test'
import { defineValidator } from '@stacksjs/validation'
import { validateActionPayload } from '@stacksjs/router/action-validation'
import { checkInput } from '../../app/Support/action-input'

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

// Forgot password answers every caller the same. What the email decides is
// which rate-limit bucket the attempt is counted in, and whether a reset
// email is sent. Record both instead of touching the cache or the mailer.
const calls: string[] = []
const realLimits = await import('../../app/Support/signin-limits')
const realAuth = await import('@stacksjs/auth')
const realRouter = await import('@stacksjs/router')
mock.module('../../app/Support/signin-limits', () => ({
  ...realLimits,
  clientAddress: () => '203.0.113.9',
  checkForgotAddressLimit: async (ip: string) => { calls.push(`address ${ip}`); return { ok: true } },
  checkForgotLimits: async (email: string, ip: string) => { calls.push(`email ${email} ${ip}`); return { ok: true } },
}))
mock.module('@stacksjs/auth', () => ({ ...realAuth, passwordResets: (email: string) => ({ sendEmail: async () => { calls.push(`send ${email}`) } }) }))
mock.module('@stacksjs/router', () => ({ ...realRouter, defer: (fn: () => unknown) => fn() }))
afterAll(() => {
  mock.module('../../app/Support/signin-limits', () => realLimits)
  mock.module('@stacksjs/auth', () => realAuth)
  mock.module('@stacksjs/router', () => realRouter)
})
const { default: ForgotPasswordAction } = await import('../../app/Actions/Auth/ForgotPasswordAction')

describe('ForgotPasswordAction', () => {
  async function forgot(email: unknown) {
    calls.length = 0
    const res = await ForgotPasswordAction.handle({ get: (key: string) => key === 'email' ? email : undefined } as never) as Response
    return { status: res.status, body: await res.json(), calls: [...calls] }
  }
  const SENT = { message: 'If that email has an account, a reset link is on its way.' }

  test('a malformed address is counted against the caller, and nothing is sent', async () => {
    for (const email of [undefined, '', '  ', 'nope'])
      expect(await forgot(email)).toEqual({ status: 200, body: SENT, calls: ['address 203.0.113.9'] })
  })

  test('an address is normalised, counted against itself, and sent a link', async () => {
    expect(await forgot(' Ada@Example.COM ')).toEqual({ status: 200, body: SENT, calls: ['email ada@example.com 203.0.113.9', 'send ada@example.com'] })
  })
})
