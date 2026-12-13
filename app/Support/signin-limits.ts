/**
 * Brute-force control on sign-in.
 *
 * Separate from the ingest limiter in app/Events/limits.ts, and deliberately
 * the opposite shape in the one way that matters: **this one fails closed.**
 * Ingest fails open because refusing a customer's data over our own broken
 * counter is worse than letting a bounded batch through. Here the thing behind
 * the counter is everybody's password, and a limiter that is unavailable is not
 * a reason to start accepting unlimited guesses.
 *
 * Two windows, because they answer different questions. Per-identifier stops
 * somebody working through a password list against one account. Per-address
 * stops the same list being sprayed across many accounts, which the
 * per-identifier window would not notice at all: one guess per account looks
 * like a hundred people mistyping.
 *
 * The email is hashed into the key rather than stored raw, so the limiter's
 * memory is not a list of who has tried to sign in.
 */
import { clientAddress as resolveRouterClientAddress } from '@stacksjs/router'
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

function makeLimiter(maxRequests: number): RateLimiter {
  return new RateLimiter({
    windowMs: WINDOW_MS,
    maxRequests,
    algorithm: 'sliding-window',
    storage: new MemoryStorage({ enableAutoCleanup: true }),
  })
}

const identifierLimiter = makeLimiter(IDENTIFIER_LIMIT)
const forgotIdentifierLimiter = makeLimiter(IDENTIFIER_LIMIT)
const addressLimiter = makeLimiter(ADDRESS_LIMIT)
const forgotAddressLimiter = makeLimiter(ADDRESS_LIMIT)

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
    const address = await addressLimiter.consume(`signin-ip:${ip}`)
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
 * Called before the password is checked, so a wrong guess and a right one cost
 * the same. Charging only failures would let an attacker probe indefinitely as
 * long as they occasionally guessed right, and it leaks which guesses were
 * close through timing.
 */
export async function checkSigninLimits(email: string, ip: string): Promise<SigninDecision> {
  try {
    const identifier = await identifierLimiter.consume(`signin:${identifierKey(email)}`)
    if (!identifier.allowed)
      return { ok: false, retryAfter: retryAfterFrom(identifier.resetTime) }

    if (ip) {
      const address = await addressLimiter.consume(`signin-ip:${ip}`)
      if (!address.allowed)
        return { ok: false, retryAfter: retryAfterFrom(address.resetTime) }
    }

    return { ok: true, retryAfter: 0 }
  }
  catch {
    // Closed, unlike ingest. See the note at the top of this file.
    return { ok: false, retryAfter: 30 }
  }
}

/**
 * Charge one password-reset request in its own bucket so repeated forgot calls
 * cannot lock a victim out of signing in on /api/auth/login.
 */
export async function checkForgotLimits(email: string, ip: string): Promise<SigninDecision> {
  try {
    const identifier = await forgotIdentifierLimiter.consume(`forgot:${identifierKey(email)}`)
    if (!identifier.allowed)
      return { ok: false, retryAfter: retryAfterFrom(identifier.resetTime) }

    if (ip) {
      const address = await forgotAddressLimiter.consume(`forgot-ip:${ip}`)
      if (!address.allowed)
        return { ok: false, retryAfter: retryAfterFrom(address.resetTime) }
    }

    return { ok: true, retryAfter: 0 }
  }
  catch {
    return { ok: false, retryAfter: 30 }
  }
}

/** Clear sign-in and forgot windows for one identity. Tests only. */
export async function resetSigninLimits(email: string, ip: string): Promise<void> {
  const key = identifierKey(email)
  await identifierLimiter.reset(`signin:${key}`)
  await forgotIdentifierLimiter.reset(`forgot:${key}`)
  if (ip) {
    await addressLimiter.reset(`signin-ip:${ip}`)
    await forgotAddressLimiter.reset(`forgot-ip:${ip}`)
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
