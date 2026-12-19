import { inviteBundle } from '../../Hq/bundle'
import type { EnhancedRequest } from '@stacksjs/bun-router'
import { Action } from '@stacksjs/actions/runtime'
import { log } from '@stacksjs/logging'
import { ConnectRefusedError } from '../../Hq/adapter'
import { hq } from '../../Hq/service'
import { checkConnectLimit } from '../../Support/connect-limits'
import { requestUser } from '../../Support/session'
import { json, tooMany } from './shared'

export default new Action({
  name: 'ApproveConnectAction',
  description: 'Approve an HQ CLI connect request after verifying origin, session, rate limit, and confirmation code',
  method: 'POST',
  apiResponse: false,

  async handle(request) {
    const req = request as unknown as EnhancedRequest
    const user = requestUser(req)
    if (!user)
      return json({ error: 'unauthorized' }, 401)

    const limit = await checkConnectLimit('approve', user.id)
    if (!limit.ok)
      return tooMany(limit.retryAfter, 'Too many attempts. Wait a minute and try again.')

    const code = String((req as { params?: Record<string, string> }).params?.code ?? '')
    const confirm = request.get('confirm')

    try {
      const result = await hq().approveConnect(code, { id: user.id }, confirm)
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
      const bundleSent = await inviteBundle(request.get('bundle'), Number(user.id), String(result.project.id))
      return json({ ok: true, project: result.project, bundleSent })
    }
    catch (error) {
      if (error instanceof ConnectRefusedError)
        return json({ error: error.message, reason: error.reason }, 409)
      log.error(`[hq] could not approve connect: ${error instanceof Error ? error.message : String(error)}`)
      return json({ error: 'Could not approve the connection. Please try again.' }, 500)
    }
  },
})
