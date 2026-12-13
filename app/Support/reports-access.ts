import { hasAnyRole } from '@stacksjs/auth/rbac'
import { tableExists } from '@stacksjs/database/runtime'

const ADMIN_ROLES = ['admin', 'super-admin']
const LOCAL_ENVS = new Set(['local', 'development', 'dev', 'test', 'testing'])

export interface ReportsViewer {
  id?: number | string
  email?: string | null
  role?: string | null
  roles?: string[] | null
  email_verified_at?: string | null
  emailVerifiedAt?: string | null
}

function isExplicitLocalEnv(): boolean {
  const raw = String(process.env.APP_ENV ?? '').trim().toLowerCase()
  return raw !== '' && LOCAL_ENVS.has(raw)
}

function hasVerifiedEmail(user: ReportsViewer): boolean {
  return Boolean(user.email_verified_at || user.emailVerifiedAt)
}

/**
 * Who may view this application's own internal reports (`/reports/*` and
 * `/api/reports/*`, which read the `users` table).
 *
 * Outside explicit local environments, access requires an admin RBAC role
 * (`admin` / `super-admin`) or a verified email listed in
 * `REPORTSHQ_STAFF_EMAILS`. Fails closed when APP_ENV is unset or unrecognized.
 */
export async function canAccessInternalReports(user: ReportsViewer | null | undefined): Promise<boolean> {
  if (!user)
    return false

  const role = String(user.role ?? '').toLowerCase()
  if (ADMIN_ROLES.includes(role))
    return true

  if (Array.isArray(user.roles) && user.roles.some(entry => ADMIN_ROLES.includes(String(entry).toLowerCase())))
    return true

  const userId = Number(user.id ?? 0)
  if (Number.isSafeInteger(userId) && userId > 0) {
    try {
      if (await tableExists('roles') && await tableExists('user_roles') && await hasAnyRole({ id: userId }, ADMIN_ROLES))
        return true
    }
    catch {
      // RBAC tables may be absent in lightweight unit harnesses; continue fail-closed.
    }
  }

  const configured = String(process.env.REPORTSHQ_STAFF_EMAILS ?? '')
    .split(',')
    .map(entry => entry.trim().toLowerCase())
    .filter(Boolean)

  const email = String(user.email ?? '').trim().toLowerCase()
  if (configured.length > 0)
    return email !== '' && configured.includes(email) && (isExplicitLocalEnv() || hasVerifiedEmail(user))

  return isExplicitLocalEnv()
}
