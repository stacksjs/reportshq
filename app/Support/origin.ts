import { config } from '@stacksjs/config'
import { env } from '@stacksjs/env'

/**
 * Who this application is, on the public web.
 *
 * Absolute (scheme and host), because it goes into a link a terminal opens.
 * Same-origin POST enforcement lives in the framework's `SameOrigin`
 * middleware (`@stacksjs/defaults/app/Middleware/SameOrigin.ts`).
 */
export function appOrigin(): string {
  const configured = String(env.APP_URL || config.app?.url || '').trim().replace(/\/+$/, '')
  if (/^https?:\/\//.test(configured))
    return configured
  if (configured) {
    const scheme = configured.endsWith('.localhost') || configured === 'localhost' ? 'http' : 'https'
    return `${scheme}://${configured}`
  }
  return `http://localhost:${env.PORT ?? 3000}`
}
