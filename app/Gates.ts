import type { GateUser } from '@stacksjs/auth'
import { hasAnyRole } from '@stacksjs/auth/rbac'
import { canAccessInternalReports } from './Support/reports-access'

export const ADMIN_ROLES = ['admin', 'super-admin']

/**
 * Authorization Gates Configuration
 *
 * Define your application's authorization gates and policy mappings here.
 * Gates provide a simple way to authorize actions, while policies
 * organize authorization logic around particular models.
 *
 * @see https://stacksjs.org/docs/security/authorization
 */

export async function isVerifiedAdmin(user: GateUser | null | undefined): Promise<boolean> {
  if (!user)
    return false
  const candidate = user as GateUser & { role?: string, roles?: string[], email_verified_at?: unknown, emailVerifiedAt?: unknown }
  const hasExplicitVerification = 'email_verified_at' in candidate || 'emailVerifiedAt' in candidate
  if (hasExplicitVerification && !candidate.email_verified_at && !candidate.emailVerifiedAt)
    return false
  const role = String(candidate.role ?? '').toLowerCase()
  if (ADMIN_ROLES.includes(role))
    return true
  if (Array.isArray(candidate.roles) && candidate.roles.some(r => ADMIN_ROLES.includes(String(r).toLowerCase())))
    return true

  const userId = Number(candidate.id ?? 0)
  if (Number.isSafeInteger(userId) && userId > 0) {
    try {
      return await hasAnyRole({ id: userId }, ADMIN_ROLES)
    }
    catch {
      return false
    }
  }
  return false
}

export const gates = {
  /**
   * Check if user can access admin area. Requires an explicit verified admin role
   * rather than an unverified email domain suffix.
   */
  'access-admin': async (user: GateUser | null) => {
    return await isVerifiedAdmin(user)
  },

  /**
   * Check if user can edit application settings.
   */
  'edit-settings': async (user: GateUser | null) => {
    return await isVerifiedAdmin(user)
  },

  /**
   * Check if user can view operational dashboard.
   */
  'view-dashboard': async (user: GateUser | null) => {
    return await isVerifiedAdmin(user)
  },

  /**
   * Check if user can view internal ReportsHQ reports.
   */
  'view-reports': async (user: GateUser | null) => {
    return await canAccessInternalReports(user as Parameters<typeof canAccessInternalReports>[0])
  },
}

/**
 * Policy mappings
 *
 * Map model names to their policy classes.
 * Policy files should be in app/Policies/ directory.
 *
 * @example
 * // Simple mapping (uses PostPolicy for Post model)
 * 'Post': 'PostPolicy',
 *
 * // Or with config:
 * 'Post': {
 *   policy: 'PostPolicy',
 *   model: 'Post',
 * },
 */
export const policies: Record<string, string | { policy: string, model?: string }> = {
  // 'Post': 'PostPolicy',
  // 'User': 'UserPolicy',
  // 'Comment': 'CommentPolicy',
}

/**
 * Before callbacks
 *
 * Run before any gate/policy check. Return true to allow,
 * false to deny, or null to continue to the actual check.
 *
 * @example
 * // Super admins bypass all checks
 * (user) => user?.role === 'super-admin' ? true : null
 */
export const before: Array<(user: GateUser | null, ability: string, args: any[]) => boolean | null | Promise<boolean | null>> = [
  // Example: Super admin bypass
  // (user, ability) => {
  //   if (user?.role === 'super-admin') {
  //     return true // Allow everything for super admins
  //   }
  //   return null // Continue to normal checks
  // },
]

/**
 * After callbacks
 *
 * Run after gate/policy checks. Can override the result.
 */
export const after: Array<(user: GateUser | null, ability: string, result: boolean, args: any[]) => boolean | void | Promise<boolean | void>> = [
  // Example: Log all authorization checks
  // (user, ability, result) => {
  //   console.log(`User ${user?.id} ${result ? 'allowed' : 'denied'} for ${ability}`)
  // },
]

export default { gates, policies, before, after }
