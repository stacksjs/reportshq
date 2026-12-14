/**
 * Brute-force control on sign-in, forgot-password, and password-reset endpoints.
 *
 * Fails closed: what sits behind these counters is account credentials, and an
 * unavailable limiter must not start accepting unlimited guesses.
 *
 * Per-address is checked BEFORE per-identifier so an already-throttled IP
 * cannot burn a victim's per-email budget and lock them out.
 */
import type { StorageProvider } from 'ts-rate-limiter'
import { clientAddress as resolveRouterClientAddress, sharedRateLimitStorage } from '@stacksjs/router'
import { MemoryStorage, RateLimiter } from 'ts-rate-limiter'

/** Attempts per window against one email address. */
export const IDENTIFIER_LIMIT = 8
/** Attempts per window from one address, across every account. */
export const ADDRESS_LIMIT = 30
/** Five minutes: long enough to make a list impractical, short enough to forgive a bad morning. */
export const WINDOW_MS = 5 * 60 * 1000

export interface SigninDecision {
  ok: boolean
  retryAfter: number
}

interface LimiterSet {
  identifier: RateLimiter
  forgotIdentifier: RateLimiter
  resetIdentifier: RateLimiter
  address: RateLimiter
  forgotAddress: RateLimiter
  resetAddress: RateLimiter
}

let limitersPromise: Promise<LimiterSet> | undefined

function makeLimiter(maxRequests: number, storage: StorageProvider): RateLimiter {
  return new RateLimiter({
    windowMs: WINDOW_MS,
    maxRequests,
    algorithm: 'sliding-window',
    storage,
  })
}

async function getLimiters(): Promise<LimiterSet> {
  if (!limitersPromise) {
    limitersPromise = (async () => {
      const shared = await sharedRateLimitStorage().catch(() => null)
      const storage = shared ?? new MemoryStorage({ enableAutoCleanup: true })
      return {
        identifier: makeLimiter(IDENTIFIER_LIMIT, storage),
        forgotIdentifier: makeLimiter(IDENTIFIER_LIMIT, storage),
        resetIdentifier: makeLimiter(IDENTIFIER_LIMIT, storage),
        address: makeLimiter(ADDRESS_LIMIT, storage),
        forgotAddress: makeLimiter(ADDRESS_LIMIT, storage),
        resetAddress: makeLimiter(ADDRESS_LIMIT, storage),
      }
    })()
  }
  return await limitersPromise
}

/** A stable key for an email that is not the email. */
function identifierKey(email: string): string {
  const hash = new Bun.CryptoHasher('sha256')
  hash.update(String(email).trim().toLowerCase())
  return hash.digest('hex').slice(0, 32)
}

function retryAfterFrom(resetTime: number): number {
  return Math.max(1, Math.ceil((resetTime - Date.now()) / 1000))
}

/**
 * Charge only the per-address sign-in window (used when email is omitted so
 * empty-email login POSTs cannot bypass app-layer throttling).
 */
export async function checkSigninAddressLimit(ip: string): Promise<SigninDecision> {
  if (!ip)
    return { ok: true, retryAfter: 0 }
  try {
    const limiters = await getLimiters()
    const address = await limiters.address.consume(`signin-ip:${ip}`)
    if (!address.allowed)
      return { ok: false, retryAfter: retryAfterFrom(address.resetTime) }
    return { ok: true, retryAfter: 0 }
  }
  catch {
    return { ok: false, retryAfter: 30 }
  }
}

/**
 * Charge one sign-in attempt.
 *
 * Checks per-address first so a throttled IP cannot lock out victim accounts
 * by draining their per-identifier budget.
 */
export async function checkSigninLimits(email: string, ip: string): Promise<SigninDecision> {
  try {
    const limiters = await getLimiters()
    if (ip) {
      const address = await limiters.address.consume(`signin-ip:${ip}`)
      if (!address.allowed)
        return { ok: false, retryAfter: retryAfterFrom(address.resetTime) }
    }

    const identifier = await limiters.identifier.consume(`signin:${identifierKey(email)}`)
    if (!identifier.allowed)
      return { ok: false, retryAfter: retryAfterFrom(identifier.resetTime) }

    return { ok: true, retryAfter: 0 }
  }
  catch {
    return { ok: false, retryAfter: 30 }
  }
}

/**
 * Charge only the per-address forgot-password window (used when email is
 * missing or malformed so bad /forgot traffic cannot drain /login IP budgets).
 */
export async function checkForgotAddressLimit(ip: string): Promise<SigninDecision> {
  if (!ip)
    return { ok: true, retryAfter: 0 }
  try {
    const limiters = await getLimiters()
    const address = await limiters.forgotAddress.consume(`forgot-ip:${ip}`)
    if (!address.allowed)
      return { ok: false, retryAfter: retryAfterFrom(address.resetTime) }
    return { ok: true, retryAfter: 0 }
  }
  catch {
    return { ok: false, retryAfter: 30 }
  }
}

/**
 * Charge one password-reset request in its own bucket so repeated forgot calls
 * cannot lock a victim out of signing in on /api/auth/login.
 */
export async function checkForgotLimits(email: string, ip: string): Promise<SigninDecision> {
  try {
    const limiters = await getLimiters()
    if (ip) {
      const address = await limiters.forgotAddress.consume(`forgot-ip:${ip}`)
      if (!address.allowed)
        return { ok: false, retryAfter: retryAfterFrom(address.resetTime) }
    }

    const identifier = await limiters.forgotIdentifier.consume(`forgot:${identifierKey(email)}`)
    if (!identifier.allowed)
      return { ok: false, retryAfter: retryAfterFrom(identifier.resetTime) }

    return { ok: true, retryAfter: 0 }
  }
  catch {
    return { ok: false, retryAfter: 30 }
  }
}

/**
 * Charge one password-reset submission per IP and per target email to block
 * distributed-IP bcrypt exhaustion against a single account.
 */
export async function checkResetLimits(email: string, ip: string): Promise<SigninDecision> {
  try {
    const limiters = await getLimiters()
    if (ip) {
      const address = await limiters.resetAddress.consume(`reset-ip:${ip}`)
      if (!address.allowed)
        return { ok: false, retryAfter: retryAfterFrom(address.resetTime) }
    }

    const identifier = await limiters.resetIdentifier.consume(`reset:${identifierKey(email)}`)
    if (!identifier.allowed)
      return { ok: false, retryAfter: retryAfterFrom(identifier.resetTime) }

    return { ok: true, retryAfter: 0 }
  }
  catch {
    return { ok: false, retryAfter: 30 }
  }
}

/** Clear sign-in, forgot, and reset windows for one identity. Tests only. */
export async function resetSigninLimits(email: string, ip: string): Promise<void> {
  const limiters = await getLimiters()
  const key = identifierKey(email)
  await limiters.identifier.reset(`signin:${key}`)
  await limiters.forgotIdentifier.reset(`forgot:${key}`)
  await limiters.resetIdentifier.reset(`reset:${key}`)
  if (ip) {
    await limiters.address.reset(`signin-ip:${ip}`)
    await limiters.forgotAddress.reset(`forgot-ip:${ip}`)
    await limiters.resetAddress.reset(`reset-ip:${ip}`)
  }
}

/**
 * The address a request came from, resolved through `@stacksjs/router`'s
 * trusted-proxy-aware helper rather than trusting a spoofable leftmost
 * `X-Forwarded-For` header.
 */
export function clientAddress(request: { headers?: { get?: (name: string) => string | null } }): string {
  try {
    const resolved = resolveRouterClientAddress(request as unknown as Request)
    if (resolved)
      return resolved
  }
  catch {
    // Fall through to 'unknown' for synthetic non-Request test objects.
  }
  return 'unknown'
}
