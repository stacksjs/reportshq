import { Action } from '@stacksjs/actions/runtime'
import { passwordResets } from '@stacksjs/auth'
import { log } from '@stacksjs/logging'
import { defer, response } from '@stacksjs/router'
import { checkForgotAddressLimit, checkForgotLimits, clientAddress } from '../../Support/signin-limits'
import { checkInput } from '../../Support/action-input'

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' }

export default new Action({
  name: 'ForgotPasswordAction',
  description: 'Send a password reset link with an anti-enumeration response',
  method: 'POST',
  apiResponse: false,

  async handle(request) {
    const input = await checkInput<{ email: string }>({ email: request.get('email') }, { email: 'AccountEmail' })
    const ip = clientAddress(request as any)
    const sent = { message: 'If that email has an account, a reset link is on its way.' }

    // A malformed address gets the same answer as any other, counted against
    // the caller's address rather than an email bucket.
    if (!input.ok) {
      const addr = await checkForgotAddressLimit(ip)
      if (!addr.ok) {
        return response.json(
          { message: 'Too many attempts. Try again in a moment.' },
          { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(addr.retryAfter) } },
        )
      }
      return response.json(sent, { status: 200, headers: NO_STORE_HEADERS })
    }

    const { email } = input.value
    const limit = await checkForgotLimits(email, ip)
    if (!limit.ok) {
      return response.json(
        { message: 'Too many attempts. Try again in a moment.' },
        { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(limit.retryAfter) } },
      )
    }

    // Track delivery via router defer() so graceful shutdown drains in-flight
    // reset emails while keeping SMTP latency off the HTTP response path.
    defer(async () => {
      try {
        await passwordResets(email).sendEmail()
      }
      catch (error: unknown) {
        log.error(`[auth] password reset send failed: ${error instanceof Error ? error.message : String(error)}`)
      }
    })

    return response.json(sent, { status: 200, headers: NO_STORE_HEADERS })
  },
})
