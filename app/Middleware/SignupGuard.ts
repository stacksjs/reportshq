import { passwordProblem } from '@stacksjs/auth'
import { HttpError } from '@stacksjs/error-handling'
import { Middleware } from '@stacksjs/router'

/**
 * SignupGuard Middleware
 *
 * Enforces `config.auth.passwordPolicy` via `@stacksjs/auth`'s `passwordProblem()`
 * on POST /api/auth/register before the framework's RegisterAction runs its
 * default-8 schema validation, ensuring a single consistent password message
 * across all password lengths.
 *
 * A missing password is left to the action, which reports which fields are required.
 */
export default new Middleware({
  name: 'signup-guard',
  priority: 2,

  async handle(request) {
    const req = request as unknown as { get?: (key: string) => unknown }
    const password = typeof req.get === 'function' ? req.get('password') : undefined
    if (typeof password === 'string' && password.length > 0) {
      const problem = await passwordProblem(password)
      if (problem)
        throw new HttpError(422, problem.message)
    }
  },
})
