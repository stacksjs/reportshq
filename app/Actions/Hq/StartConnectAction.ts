import type { EnhancedRequest } from '@stacksjs/bun-router'
import type { HqRequest } from '@stacksjs/hq/service'
import { Action } from '@stacksjs/actions/runtime'
import { hq } from '../../Hq/service'
import { checkConnectLimit } from '../../Support/connect-limits'
import { clientAddress } from '../../Support/signin-limits'
import { tooMany } from './shared'

export default new Action({
  name: 'StartConnectAction',
  description: 'Issue an HQ CLI connect code and confirmation code',
  method: 'POST',
  apiResponse: false,

  async handle(request) {
    const req = request as unknown as EnhancedRequest
    const limit = await checkConnectLimit('start', clientAddress(req))
    if (!limit.ok)
      return tooMany(limit.retryAfter)

    return hq().startConnect(req as unknown as HqRequest)
  },
})
