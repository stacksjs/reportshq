import { Action } from '@stacksjs/actions/runtime'
import { passwordResets } from '@stacksjs/auth'
import { log } from '@stacksjs/logging'
import { response } from '@stacksjs/router'
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_TOO_LONG_MESSAGE,
  PASSWORD_TOO_SHORT_MESSAGE,
} from '../../Support/password-rule'
import { readBody } from '../Hq/shared'

export default new Action({
  name: 'ResetPasswordAction',
  description: 'Consume a password reset link and revoke existing sessions',
  method: 'POST',
  apiResponse: false,

  async handle(request) {
    const payload = await readBody(request as any)
    const email = String(payload.email ?? '').trim().toLowerCase()
    const token = String(payload.token ?? '').trim()
    const password = String(payload.password ?? '')

    if (!email || !token)
      return response.json({ message: 'That reset link is not valid.' }, 422)

    if (password.trim().length === 0 || password.length < PASSWORD_MIN_LENGTH)
      return response.json({ message: PASSWORD_TOO_SHORT_MESSAGE }, 422)

    if (password.length > PASSWORD_MAX_LENGTH)
      return response.json({ message: PASSWORD_TOO_LONG_MESSAGE }, 422)

    try {
      const result = await passwordResets(email).resetPassword(token, password)
      if (!result.success)
        return response.json({ message: result.message || 'That reset link is not valid or has expired.' }, 422)

      return response.json({ reset: true })
    }
    catch (error) {
      log.error(`[auth] password reset failed: ${error instanceof Error ? error.message : String(error)}`)
      return response.json({ message: 'Could not reset the password. Request a new link and try again.' }, 422)
    }
  },
})
