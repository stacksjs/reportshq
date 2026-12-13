import { describe, expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { actions } from '../../storage/framework/auto-imports/actions'
import { middleware } from '../../storage/framework/auto-imports/middleware'

/**
 * Signing in is the framework's, and the registry knows it.
 *
 * The router resolves an action string through
 * storage/framework/auto-imports/actions.ts FIRST and does not check that the
 * file is there. So an app action that was deleted without regenerating the
 * registry leaves its name pointing at nothing, and every request to that
 * route is a 500. These fail on that commit instead.
 */

const root = join(import.meta.dir, '../..')
const registryDir = join(root, 'storage/framework/auto-imports')

/** Where a registry entry points on disk, or nothing for a package path. */
function onDisk(target: string): string {
  return target.startsWith('.') ? join(registryDir, target) : ''
}

const SIGN_IN = ['LoginAction', 'RegisterAction', 'VerifyTwoFactorLoginAction', 'LogoutAction'] as const

describe('the sign-in actions', () => {
  test('are the framework defaults, with no copy in app/Actions/Auth', () => {
    const registry = actions as Record<string, string>

    for (const name of SIGN_IN) {
      expect(existsSync(join(root, `app/Actions/Auth/${name}.ts`))).toBeFalse()
      expect(registry[`Actions/Auth/${name}`]).toBe(`@stacksjs/defaults/app/Actions/Auth/${name}.ts`)
      expect(existsSync(join(root, `node_modules/@stacksjs/defaults/app/Actions/Auth/${name}.ts`))).toBeTrue()
    }
  })

  test('have no cookie helper of the app\'s own beside them', () => {
    expect(existsSync(join(root, 'app/Support/authCookie.ts'))).toBeFalse()
    expect((actions as Record<string, string>)['Actions/Auth/authCookie']).toBeUndefined()
  })

  test('sit behind this app\'s own rules, as middleware the registry can find', async () => {
    const registry = middleware as Record<string, string>
    for (const name of ['SigninLimits', 'SignupGuard'])
      expect(existsSync(onDisk(registry[name] ?? ''))).toBeTrue()

    const routes = await Bun.file(join(root, 'routes/auth.ts')).text()
    expect(routes).toContain('route.post(\'/login\', \'Actions/Auth/LoginAction\').middleware(\'signin-limits\').middleware(\'same-origin\').skipCsrf()')
    expect(routes).toContain('route.post(\'/verify-two-factor-login\', \'Actions/Auth/VerifyTwoFactorLoginAction\').middleware(\'same-origin\').skipCsrf()')
    expect(routes).toContain('route.post(\'/logout\', \'Actions/Auth/LogoutAction\').skipCsrf().middleware(\'same-origin\')')

    const aliases = await Bun.file(join(root, 'app/Middleware.ts')).text()
    expect(aliases).toContain('\'signin-limits\': \'SigninLimits\'')
  })
})

describe('the auto-imports registry', () => {
  test('names no app file that is not there', () => {
    for (const registry of [actions, middleware] as Array<Record<string, string>>) {
      for (const [name, target] of Object.entries(registry)) {
        const path = onDisk(target)
        if (path && !existsSync(path))
          throw new Error(`${name} points at ${target}, which does not exist. Run ./buddy generate:auto-imports.`)
      }
    }
    expect(Object.keys(actions).length).toBeGreaterThan(0)
  })
})
