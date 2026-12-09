import type { EnhancedRequest } from '@stacksjs/bun-router'
import { Action } from '@stacksjs/actions/runtime'
import { log } from '@stacksjs/logging'
import { ConnectRefusedError } from '../../Hq/adapter'
import { hq } from '../../Hq/service'
import { checkConnectLimit } from '../../Support/connect-limits'
import { sameOrigin } from '../../Support/origin'
import { requestUser } from '../../Support/session'
import { json, readBody, tooMany } from './shared'

export default new Action({
  name: 'ApproveConnectAction',
  description: 'Approve an HQ CLI connect request after verifying origin, session, rate limit, and confirmation code',
  method: 'POST',
  apiResponse: false,

  async handle(request) {
    const req = request as unknown as EnhancedRequest
    if (!sameOrigin(req))
      return json({ error: 'forbidden' }, 403)
    const user = requestUser(req)
    if (!user)
      return json({ error: 'unauthorized' }, 401)

    const limit = await checkConnectLimit('approve', user.id)
    if (!limit.ok)
      return tooMany(limit.retryAfter, 'Too many attempts. Wait a minute and try again.')

    const code = String((req as { params?: Record<string, string> }).params?.code ?? '')

    try {
      const result = await hq().approveConnect(code, { id: user.id }, (await readBody(req)).confirm)
      if (!result.ok) {
        if (result.reason === 'confirmation_mismatch') {
          return json({
            error: 'That code does not match. Enter the confirmation code your terminal is showing.',
            reason: 'confirmation_mismatch',
          }, 422)
        }
        if (result.reason === 'too_many_attempts') {
          return json({
            error: 'Too many failed confirmation attempts. Run the command again.',
            reason: 'too_many_attempts',
          }, 429)
        }
        return json({
          error: result.reason === 'already_approved'
            ? 'This connection was already approved.'
            : 'This connection request has expired. Run the command again.',
          reason: result.reason,
        }, result.reason === 'already_approved' ? 409 : 410)
      }
      return json({ ok: true, project: result.project })
    }
    catch (error) {
      if (error instanceof ConnectRefusedError)
        return json({ error: error.message, reason: error.reason }, 409)
      log.error(`[hq] could not approve connect: ${error instanceof Error ? error.message : String(error)}`)
      return json({ error: 'Could not approve the connection. Please try again.' }, 500)
    }
  },
})
