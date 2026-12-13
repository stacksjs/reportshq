import { isLocalDeployment } from '@stacksjs/env'

export interface ReportsViewer {
  id?: number | string
  email?: string | null
  role?: string | null
  roles?: string[] | null
}

/**
 * Who may view this application's own internal reports (`/reports/*` and
 * `/api/reports/*`, which read the `users` table).
 *
 * Outside local deployments, access is restricted to users with an explicit
 * admin role or whose email is listed in `REPORTSHQ_STAFF_EMAILS`, so random
 * self-registered signups cannot read internal signup velocity or operator
 * licence notices.
 */
export function canAccessInternalReports(user: ReportsViewer | null | undefined): boolean {
  if (!user)
    return false

  const role = String(user.role ?? '').toLowerCase()
  if (role === 'admin' || role === 'super-admin')
    return true

  if (Array.isArray(user.roles) && user.roles.some(entry => ['admin', 'super-admin'].includes(String(entry).toLowerCase())))
    return true

  const configured = String(process.env.REPORTSHQ_STAFF_EMAILS ?? '')
    .split(',')
    .map(entry => entry.trim().toLowerCase())
    .filter(Boolean)

  const email = String(user.email ?? '').trim().toLowerCase()
  if (configured.length > 0)
    return email !== '' && configured.includes(email)

  return isLocalDeployment()
}
