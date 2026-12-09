import { HttpError } from '@stacksjs/error-handling'
import { Middleware } from '@stacksjs/router'
import { PASSWORD_MIN_LENGTH, PASSWORD_TOO_SHORT_MESSAGE } from '../Support/password-rule'

/**
 * SignupGuard Middleware
 *
 * The one rule this app adds to creating an account: a password of at least
 * ten characters, where the framework's own floor is eight. POST
 * /api/auth/register resolves to the framework's RegisterAction, so the rule
 * rides in front of it, and nothing is written or emailed for a request it
 * refuses. Resetting a password enforces the same number
 * (app/Actions/Auth/ResetPasswordAction.ts).
 *
 * A missing password is left to the action, which says which fields it needs.
 *
 * Usage: route.post('/register', 'Actions/Auth/RegisterAction').middleware('signup-guard')
 */
export default new Middleware({
  name: 'signup-guard',
  priority: 2,

  handle(request) {
    const req = request as unknown as { get?: (key: string) => unknown }
    const password = typeof req.get === 'function' ? req.get('password') : undefined
    if (typeof password === 'string' && password.length > 0 && password.length < PASSWORD_MIN_LENGTH)
      throw new HttpError(422, PASSWORD_TOO_SHORT_MESSAGE)
  },
})
