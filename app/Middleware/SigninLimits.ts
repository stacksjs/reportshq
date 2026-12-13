import { Middleware } from '@stacksjs/router'
import { checkSigninAddressLimit, checkSigninLimits, clientAddress } from '../Support/signin-limits'

/**
 * SigninLimits Middleware
 *
 * Charges one sign-in attempt against the brute-force windows in
 * `app/Support/signin-limits.ts` before the framework's LoginAction looks at
 * the password, so a right guess and a wrong one cost the same.
 */
export default new Middleware({
  name: 'signin-limits',
  priority: 2,

  async handle(request) {
    const req = request as unknown as { get?: (key: string) => unknown, headers?: { get?: (name: string) => string | null } }
    const email = String((typeof req.get === 'function' ? req.get('email') : '') ?? '').trim().toLowerCase()
    const ip = clientAddress(req)
    const limit = email
      ? await checkSigninLimits(email, ip)
      : await checkSigninAddressLimit(ip)

    if (limit.ok)
      return

    throw new Response(JSON.stringify({ message: 'Too many attempts. Try again in a moment.' }), {
      status: 429,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'private, no-store',
        'Retry-After': String(limit.retryAfter),
      },
    })
  },
})
