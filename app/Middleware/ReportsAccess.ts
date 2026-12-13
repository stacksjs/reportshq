import { HttpError } from '@stacksjs/error-handling'
import { Middleware } from '@stacksjs/router'
import { canAccessInternalReports } from '../Support/reports-access'
import { requestUser } from '../Support/session'

/**
 * Restricts internal `/api/reports/*` routes to operators/admins outside
 * local development so self-registered signups cannot read internal metrics.
 */
export default new Middleware({
  name: 'reports-access',
  priority: 3,

  async handle(request) {
    const user = requestUser(request as any)
    if (!await canAccessInternalReports(user))
      throw new HttpError(403, 'Forbidden')
  },
})
