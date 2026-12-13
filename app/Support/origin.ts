import { config } from '@stacksjs/config'
import { env } from '@stacksjs/env'

const LOCAL_ENVS = new Set(['local', 'development', 'dev', 'test', 'testing'])

function isExplicitLocalEnv(): boolean {
  const raw = String(process.env.APP_ENV ?? process.env.NODE_ENV ?? '').trim().toLowerCase()
  return raw !== '' && LOCAL_ENVS.has(raw)
}

function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost'
    || hostname.endsWith('.localhost')
    || hostname === '127.0.0.1'
    || hostname === '::1'
    || hostname === '[::1]'
}

function normalizedOrigin(url: URL): string {
  const defaultPort = (url.protocol === 'https:' && url.port === '443')
    || (url.protocol === 'http:' && url.port === '80')
  const port = defaultPort ? '' : (url.port ? `:${url.port}` : '')
  return `${url.protocol}//${url.hostname.toLowerCase()}${port}`
}

/**
 * Who this application is, on the public web.
 *
 * Absolute (scheme and host), because it goes into a link a terminal opens.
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

/** Read on every call: config overrides resolve after module load. */
function allowedOrigins(): Set<string> {
  const origins = new Set<string>()
  for (const configured of [env.APP_URL, env.APP_DOMAIN, appOrigin()]) {
    const raw = String(configured ?? '').trim()
    if (!raw)
      continue
    try {
      const defaultScheme = raw === 'localhost' || raw.endsWith('.localhost') ? 'http://' : 'https://'
      const parsed = new URL(raw.includes('://') ? raw : `${defaultScheme}${raw}`)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')
        continue
      origins.add(normalizedOrigin(parsed))
      // `www.` beside the bare public host: the redirect to the apex happens
      // after the browser has already chosen the Origin it sends.
      if (!isLoopbackHost(parsed.hostname)) {
        const alt = new URL(parsed.toString())
        alt.hostname = parsed.hostname.startsWith('www.') ? parsed.hostname.slice(4) : `www.${parsed.hostname}`
        origins.add(normalizedOrigin(alt))
      }
    }
    catch {
      // Not a valid origin.
    }
  }
  return origins
}

/**
 * Is this request from one of our own origins?
 *
 * Compares full scheme + host (blocking http -> https downgrade), rejects
 * `Sec-Fetch-Site: cross-site`, rejects empty/`null` `Origin`, and falls back
 * to `Referer` when `Origin` is absent.
 */
export function sameOrigin(request: { url?: string, headers?: { get?: (name: string) => string | null } }): boolean {
  const fetchSite = request.headers?.get?.('sec-fetch-site')?.trim().toLowerCase()
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none')
    return false

  const allowed = allowedOrigins()
  if (isExplicitLocalEnv() && typeof request.url === 'string' && request.url.trim()) {
    try {
      const reqUrl = new URL(request.url)
      if ((reqUrl.protocol === 'http:' || reqUrl.protocol === 'https:') && isLoopbackHost(reqUrl.hostname))
        allowed.add(normalizedOrigin(reqUrl))
    }
    catch {
      // Relative or non-URL request target.
    }
  }
  const rawOrigin = request.headers?.get?.('origin')
  if (rawOrigin !== null && rawOrigin !== undefined) {
    const origin = rawOrigin.trim()
    if (!origin || origin.toLowerCase() === 'null')
      return false
    try {
      const parsed = new URL(origin)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')
        return false
      return allowed.has(normalizedOrigin(parsed))
    }
    catch {
      return false
    }
  }

  const rawReferer = request.headers?.get?.('referer')?.trim()
  if (rawReferer) {
    try {
      const parsed = new URL(rawReferer)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')
        return false
      return allowed.has(normalizedOrigin(parsed))
    }
    catch {
      return false
    }
  }

  // Browser requests carrying cookies without Origin, Referer, or Fetch
  // Metadata fail closed so cross-site POSTs that strip headers cannot ride a session.
  if (!fetchSite && request.headers?.get?.('cookie')?.trim())
    return false

  return true
}
