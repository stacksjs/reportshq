import { isVerifiedAdmin } from '../Gates'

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
 * Outside explicit local environments, access requires a verified admin RBAC
 * role (`admin` / `super-admin`) or a verified email listed in
 * `REPORTSHQ_STAFF_EMAILS`. Fails closed when APP_ENV is unset or unrecognized.
 */
export async function canAccessInternalReports(user: ReportsViewer | null | undefined): Promise<boolean> {
  if (!user)
    return false

  if (await isVerifiedAdmin(user as Parameters<typeof isVerifiedAdmin>[0]))
    return true

  const configured = String(process.env.REPORTSHQ_STAFF_EMAILS ?? '')
    .split(',')
    .map(entry => entry.trim().toLowerCase())
    .filter(Boolean)

  const email = String(user.email ?? '').trim().toLowerCase()
  if (configured.length > 0)
    return email !== '' && configured.includes(email) && (isExplicitLocalEnv() || hasVerifiedEmail(user))

  return isExplicitLocalEnv()
}
