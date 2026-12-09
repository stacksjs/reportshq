import { Middleware } from '@stacksjs/router'
import { checkSigninLimits, clientAddress } from '../Support/signin-limits'

/**
 * SigninLimits Middleware
 *
 * Charges one sign-in attempt against the brute-force windows in
 * `app/Support/signin-limits.ts` before the framework's LoginAction looks at
 * the password, so a right guess and a wrong one cost the same. This is the
 * app's own rule, which is why it is a middleware and not part of the action:
 * POST /api/auth/login resolves to the framework default, and the limits ride
 * in front of it.
 *
 * A request with no email is let through uncharged. It cannot sign anybody
 * in, and the action answers it with a validation error.
 *
 * Usage: route.post('/login', 'Actions/Auth/LoginAction').middleware('signin-limits')
 */
export default new Middleware({
  name: 'signin-limits',
  priority: 2,

  async handle(request) {
    const req = request as unknown as { get?: (key: string) => unknown, headers?: { get?: (name: string) => string | null } }
    const email = String((typeof req.get === 'function' ? req.get('email') : '') ?? '').trim().toLowerCase()
    if (!email)
      return

    const limit = await checkSigninLimits(email, clientAddress(req))
    if (limit.ok)
      return

    throw new Response(JSON.stringify({ message: 'Too many attempts. Try again in a moment.' }), {
      status: 429,
      headers: { 'Content-Type': 'application/json', 'Retry-After': String(limit.retryAfter) },
    })
  },
})
