import { HttpError } from '@stacksjs/error-handling'
import { Middleware } from '@stacksjs/router'
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_TOO_LONG_MESSAGE,
  PASSWORD_TOO_SHORT_MESSAGE,
} from '../Support/password-rule'

/**
 * SignupGuard Middleware
 *
 * Enforces this app's password policy (10..255 characters, non-whitespace) on
 * POST /api/auth/register before the framework's RegisterAction runs.
 *
 * A missing password is left to the action, which reports which fields are required.
 */
export default new Middleware({
  name: 'signup-guard',
  priority: 2,

  handle(request) {
    const req = request as unknown as { get?: (key: string) => unknown }
    const password = typeof req.get === 'function' ? req.get('password') : undefined
    if (typeof password === 'string' && password.length > 0) {
      if (password.trim().length === 0 || password.length < PASSWORD_MIN_LENGTH)
        throw new HttpError(422, PASSWORD_TOO_SHORT_MESSAGE)
      if (password.length > PASSWORD_MAX_LENGTH)
        throw new HttpError(422, PASSWORD_TOO_LONG_MESSAGE)
    }
  },
})
