import type { EnhancedRequest } from '@stacksjs/bun-router'
import { Action } from '@stacksjs/actions/runtime'
import { hq } from '../../Hq/service'
import { checkConnectLimit } from '../../Support/connect-limits'
import { clientAddress } from '../../Support/signin-limits'
import { toHqRequest, tooMany } from './shared'

export default new Action({
  name: 'PollConnectAction',
  description: 'Poll an HQ CLI connect code for approval and one-time licence delivery',
  method: 'GET',
  apiResponse: false,

  async handle(request) {
    const req = request as unknown as EnhancedRequest
    const limit = await checkConnectLimit('poll', clientAddress(req))
    if (!limit.ok)
      return tooMany(limit.retryAfter)

    const code = String((req as { params?: Record<string, string> }).params?.code ?? '')
    return hq().pollConnect(toHqRequest(req), code)
  },
})
