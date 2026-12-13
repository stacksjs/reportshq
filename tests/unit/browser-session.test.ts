import { describe, expect, it } from 'bun:test'
import process from 'node:process'
import {
  authCookieForBrowserSession,
  browserSessionRemembered,
  resolveBrowserSessionPolicy,
  shouldSecureAuthCookie,
} from '@stacksjs/auth'

/**
 * The browser session contract: how long a sign-in lasts and what the cookie
 * that carries it looks like.
 *
 * The framework issues the session; `config/auth.ts` is the only thing this app
 * contributes to it. So these read that file itself, not a fixture: a deleted
 * or mistyped block fails here, where it is cheap, instead of signing somebody
 * out 23 days early with nothing else failing.
 */

const WEEK_MS = 7 * 24 * 60 * 60 * 1000
const MONTH_MS = 30 * 24 * 60 * 60 * 1000
const WEEK_MINUTES = 7 * 24 * 60
const MONTH_MINUTES = 30 * 24 * 60

interface AuthConfigShape {
  tokenExpiry?: number
  browserSession?: { baselineLifetime?: number, rememberedLifetime?: number, withRefreshToken?: boolean, logoutRedirect?: string }
  cookie?: { name?: string, path?: string, sameSite?: string, secure?: unknown, domain?: string, maxAge?: number }
}

async function appAuthConfig(): Promise<AuthConfigShape> {
  return (await import('../../config/auth')).default as AuthConfigShape
}

/** config/auth.ts evaluated again under another APP_ENV, then put back. */
async function authConfigUnder(appEnv: string | undefined): Promise<AuthConfigShape> {
  const previous = { app: process.env.APP_ENV, node: process.env.NODE_ENV }
  if (appEnv === undefined)
    delete process.env.APP_ENV
  else process.env.APP_ENV = appEnv
  delete process.env.NODE_ENV
  try {
    return (await import(`../../config/auth.ts?env=${encodeURIComponent(String(appEnv))}`)).default as AuthConfigShape
  }
  finally {
    for (const [key, value] of [['APP_ENV', previous.app], ['NODE_ENV', previous.node]] as const) {
      if (value === undefined)
        delete process.env[key]
      else process.env[key] = value
    }
  }
}

describe('browser session: lifetimes from config/auth.ts', () => {
  it('is a week unchecked and 30 days with "Keep me signed in"', async () => {
    const auth = await appAuthConfig()

    expect(resolveBrowserSessionPolicy(undefined, auth).expiresInMinutes).toBe(WEEK_MINUTES)
    expect(resolveBrowserSessionPolicy(false, auth).lifetimeMs).toBe(WEEK_MS)
    expect(resolveBrowserSessionPolicy(true, auth).expiresInMinutes).toBe(MONTH_MINUTES)
    expect(resolveBrowserSessionPolicy(true, auth).lifetimeMs).toBe(MONTH_MS)
  })

  /**
   * Why `rememberedLifetime` is written out in the config: it defaults to the
   * baseline, so a config without it turns 30 days into 7 without an error.
   */
  it('would collapse to a week if rememberedLifetime were left out', () => {
    const untiered = { tokenExpiry: WEEK_MS, browserSession: { baselineLifetime: WEEK_MS } }
    expect(resolveBrowserSessionPolicy(true, untiered).expiresInMinutes).toBe(WEEK_MINUTES)
  })

  it('accepts every form the sign-in page can send for the checkbox', async () => {
    const auth = await appAuthConfig()

    for (const value of [true, 1, '1', 'true', 'on', 'yes', 'TRUE', ' true '])
      expect(resolveBrowserSessionPolicy(value, auth).expiresInMinutes).toBe(MONTH_MINUTES)
    for (const value of [false, 0, undefined, null, '', '0', 'false', 'off', 'no'])
      expect(resolveBrowserSessionPolicy(value, auth).expiresInMinutes).toBe(WEEK_MINUTES)
    expect(browserSessionRemembered('on')).toBe(true)
  })

  /**
   * The cookie is the session and it ends when its lifetime does. A refresh
   * token would be a second, longer credential in the response body that
   * nothing in this app uses.
   */
  it('issues no refresh token', async () => {
    expect(resolveBrowserSessionPolicy(true, await appAuthConfig()).withRefreshToken).toBe(false)
  })

  it('sends a plain form sign-out to the sign-in page', async () => {
    expect((await appAuthConfig()).browserSession?.logoutRedirect).toBe('/login')
  })
})

describe('browser session: the cookie from config/auth.ts', () => {
  it('is auth-token, site-wide, SameSite=Lax, with no domain or fixed age', async () => {
    const { cookie } = await appAuthConfig()

    expect(cookie?.name).toBe('auth-token')
    expect(cookie?.path).toBe('/')
    expect(cookie?.sameSite).toBe('Lax')
    // A fixed maxAge would override the per-sign-in lifetime; a domain would
    // widen the cookie to sibling hosts.
    expect(cookie?.maxAge).toBeUndefined()
    expect(cookie?.domain).toBeUndefined()
  })

  /**
   * The predicate the app's own cookie helper used: Secure everywhere except a
   * local environment. Left to the framework it would be inferred from
   * `config.app.url`, whose fallback is a `.localhost` host.
   */
  it('is Secure in production, when APP_ENV is unset, and anywhere that is not a local environment', async () => {
    for (const name of ['production', 'prod', 'staging', 'Production', undefined])
      expect((await authConfigUnder(name)).cookie?.secure).toBe(true)
    // An APP_ENV that failed to decrypt is not a local name: towards Secure.
    expect((await authConfigUnder('encrypted:v2:abc')).cookie?.secure).toBe(true)
  })

  it('is not Secure on a local environment, where the app is plain http', async () => {
    for (const name of ['local', 'development', 'dev', 'test', 'testing', 'Development'])
      expect((await authConfigUnder(name)).cookie?.secure).toBe(false)
  })

  it('shows what the framework would infer without it', () => {
    expect(shouldSecureAuthCookie({ url: 'https://reportshq.org' })).toBe(true)
    expect(shouldSecureAuthCookie({ url: 'reportshq.localhost' })).toBe(false)
  })
})

describe('browser session: the cookie the framework writes', () => {
  it('carries the token under auth-token, HttpOnly, with the issued lifetime as Max-Age', () => {
    const token = 'deadbeef'.repeat(10)
    const cookie = authCookieForBrowserSession(token, WEEK_MINUTES * 60)

    // An access token is hex, on which the cookie encoding is the identity.
    expect(cookie).toContain(`auth-token=${token}`)
    expect(cookie).toContain('Path=/')
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Max-Age=604800')
    expect(authCookieForBrowserSession(token, MONTH_MINUTES * 60)).toContain('Max-Age=2592000')
  })

  it('refuses to invent a lifetime when issuance did not report one', () => {
    expect(() => authCookieForBrowserSession('token', undefined)).toThrow(TypeError)
    expect(() => authCookieForBrowserSession('token', 0)).toThrow(TypeError)
  })
})
