import { Action } from '@stacksjs/actions/runtime'
import { passwordResets } from '@stacksjs/auth'
import { log } from '@stacksjs/logging'
import { response } from '@stacksjs/router'
import { checkResetLimits, clientAddress } from '../../Support/signin-limits'

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' }

export default new Action({
  name: 'ResetPasswordAction',
  description: 'Consume a password reset link and revoke existing sessions',
  method: 'POST',
  apiResponse: false,

  async handle(request) {
    const email = String(request.get('email') ?? '').trim().toLowerCase()
    const token = String(request.get('token') ?? '').trim()
    const password = String(request.get('password') ?? '')

    if (!email || !token)
      return response.json({ message: 'That reset link is not valid.' }, { status: 422, headers: NO_STORE_HEADERS })

    const limit = await checkResetLimits(email, clientAddress(request as any))
    if (!limit.ok) {
      return response.json(
        { message: 'Too many attempts. Try again in a moment.' },
        { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(limit.retryAfter) } },
      )
    }

    try {
      const result = await passwordResets(email).resetPassword(token, password)
      if (!result.success) {
        return response.json(
          { message: result.message || 'That reset link is not valid or has expired.' },
          { status: 422, headers: NO_STORE_HEADERS },
        )
      }

      return response.json({ reset: true }, { status: 200, headers: NO_STORE_HEADERS })
    }
    catch (error) {
      log.error(`[auth] password reset failed: ${error instanceof Error ? error.message : String(error)}`)
      return response.json(
        { message: 'Could not reset the password. Request a new link and try again.' },
        { status: 422, headers: NO_STORE_HEADERS },
      )
    }
  },
})
