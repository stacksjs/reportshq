import { Action } from '@stacksjs/actions/runtime'
import { passwordResets } from '@stacksjs/auth'
import { log } from '@stacksjs/logging'
import { defer, response } from '@stacksjs/router'
import { readBody } from '../../Support/http'
import { checkForgotLimits, checkSigninAddressLimit, clientAddress } from '../../Support/signin-limits'

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' }

export default new Action({
  name: 'ForgotPasswordAction',
  description: 'Send a password reset link with an anti-enumeration response',
  method: 'POST',
  apiResponse: false,

  async handle(request) {
    const payload = await readBody(request as any)
    const email = String(payload.email ?? '').trim().toLowerCase()
    const ip = clientAddress(request as any)
    const sent = { message: 'If that email has an account, a reset link is on its way.' }

    if (!email || !email.includes('@')) {
      const addr = await checkSigninAddressLimit(ip)
      if (!addr.ok) {
        return response.json(
          { message: 'Too many attempts. Try again in a moment.' },
          { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(addr.retryAfter) } },
        )
      }
      return response.json(sent, { status: 200, headers: NO_STORE_HEADERS })
    }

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
