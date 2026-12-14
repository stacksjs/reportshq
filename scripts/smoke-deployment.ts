import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

interface SmokeContract {
  domain: string
  homeText: string
  /** Whether POST /api/email/subscribe is registered in that app. */
  subscribe: boolean
  /** Where sign-in answers, and whether that route is CSRF guarded. */
  signIn: { path: string, csrf: boolean } | null
  /** Additional HTML routes to inspect for unresolved STX attributes. */
  extraPages?: string[]
  /** Protected API endpoint that must reject anonymous requests with 401. */
  anonymous401Path?: string
  /** Authenticated page to verify with the issued session cookie when sign-in succeeds. */
  authenticatedPath?: string
}

const CONTRACTS: Record<string, SmokeContract> = {
  analyticshq: { domain: 'analyticshq.org', homeText: 'analyticshq', subscribe: true, signIn: { path: '/login', csrf: false } },
  bughq: { domain: 'bughq.org', homeText: 'Error tracking for people who ship.', subscribe: false, signIn: { path: '/login', csrf: false } },
  commshq: { domain: 'commshq.org', homeText: 'Grow an audience worth knowing.', subscribe: true, signIn: null },
  loghq: { domain: 'loghq.org', homeText: 'Your logs, finally worth reading.', subscribe: true, signIn: null },
  reportshq: {
    domain: 'reportshq.org',
    homeText: 'Reports that build themselves',
    subscribe: false,
    signIn: { path: '/api/auth/login', csrf: false },
    extraPages: ['/pricing', '/account', '/reports'],
    anonymous401Path: '/api/reports/schema',
    authenticatedPath: '/account',
  },
  status: { domain: 'statushq.org', homeText: 'Know the moment', subscribe: true, signIn: { path: '/api/login', csrf: true } },
}

export function unresolvedAttributes(html: string): string[] {
  const found = new Set<string>()
  for (const m of html.matchAll(/\s([a-zA-Z_:@][\w:.-]*)\s*=\s*"([^"]*\{\{[^"]*)"/g))
    found.add(`${m[1]}="${m[2].trim()}"`)
  return [...found]
}

export function extractAuthCookiePair(setCookieHeader: string): string | null {
  const match = /^\s*(auth-token=[^;\s]+)/.exec(setCookieHeader)
  return match?.[1] ?? null
}

async function main(): Promise<void> {
  const projectRoot = resolve(import.meta.dir, '..')
  const packageJson = JSON.parse(readFileSync(resolve(projectRoot, 'package.json'), 'utf8')) as { name?: string }
  const packageName = String(packageJson.name || '')
  const directoryName = projectRoot.split('/').pop() || ''
  const appName = CONTRACTS[packageName] ? packageName : directoryName
  const contract = CONTRACTS[appName]

  if (!contract) throw new Error(`No deployment smoke contract exists for ${appName || '(unnamed)'}.`)

  const baseUrl = String(process.env.SMOKE_BASE_URL || `https://${contract.domain}`).replace(/\/$/, '')
  const attempts = Math.max(1, Number(process.env.SMOKE_ATTEMPTS || 10))
  const pauseMs = Math.max(0, Number(process.env.SMOKE_RETRY_MS || 3000))

  async function readWithRetry(path: string): Promise<string> {
    let lastFailure = 'no response'
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        const separator = path.includes('?') ? '&' : '?'
        const response = await fetch(`${baseUrl}${path}${separator}smoke=${Date.now()}`, {
          headers: { accept: path === '/robots.txt' ? 'text/plain' : 'text/html' },
          redirect: 'follow',
          signal: AbortSignal.timeout(10_000),
        })
        const body = await response.text()
        if (response.ok) return body
        lastFailure = `HTTP ${response.status}`
      }
      catch (error) {
        lastFailure = error instanceof Error ? error.message : String(error)
      }
      if (attempt < attempts) await Bun.sleep(pauseMs)
    }
    throw new Error(`${baseUrl}${path} failed after ${attempts} attempts: ${lastFailure}`)
  }

  const home = await readWithRetry('/')
  if (!home.includes(contract.homeText)) throw new Error(`Homepage does not contain the expected release marker: ${contract.homeText}`)

  const login = await readWithRetry('/login')
  if (!/<(?:form|main)\b/i.test(login)) throw new Error('Login smoke response does not contain an application form or main region.')

  const pagesToInspect: [string, string][] = [['homepage', home], ['login', login]]
  for (const extraPath of contract.extraPages ?? []) {
    const html = await readWithRetry(extraPath)
    pagesToInspect.push([extraPath, html])
  }

  for (const [label, body] of pagesToInspect) {
    const leftovers = unresolvedAttributes(body)
    if (leftovers.length > 0) {
      throw new Error(
        `Deployed ${label} ships ${leftovers.length} unresolved stx expression(s) in attributes, `
        + `so a component rendered its own template instead of its output: ${leftovers.join(', ')}`,
      )
    }
  }

  if (contract.anonymous401Path) {
    const res = await fetch(`${baseUrl}${contract.anonymous401Path}`, {
      headers: { accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    })
    if (res.status !== 401) {
      throw new Error(
        `Anonymous GET ${contract.anonymous401Path} returned ${res.status}, expected 401.`,
      )
    }
  }

  const SMOKE_SUBSCRIBER = 'smoke-probe@example.invalid'

  async function assertSubscribeWorks(): Promise<void> {
    let lastFailure = 'no response'
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        const response = await fetch(`${baseUrl}/api/email/subscribe`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'accept': 'application/json' },
          body: JSON.stringify({ email: SMOKE_SUBSCRIBER, source: 'deploy-smoke' }),
          signal: AbortSignal.timeout(10_000),
        })
        const body = await response.text()

        if (response.status >= 500) {
          throw new Error(
            `${baseUrl}/api/email/subscribe answered ${response.status}. The route is registered and `
            + `the handler threw, which is what a missing \`subscribers\` table looks like from outside. `
            + `Check that migrations ran on this box. Body: ${body.slice(0, 200)}`,
          )
        }

        if (!response.ok) {
          lastFailure = `HTTP ${response.status}`
        }
        else {
          const parsed = JSON.parse(body) as { success?: boolean, message?: string }
          if (parsed.success !== true)
            throw new Error(`Subscribe endpoint returned success=${parsed.success}: ${body.slice(0, 200)}`)
          return
        }
      }
      catch (error) {
        if (error instanceof Error && error.message.startsWith(baseUrl)) throw error
        if (error instanceof Error && error.message.startsWith('Subscribe endpoint')) throw error
        lastFailure = error instanceof Error ? error.message : String(error)
      }
      if (attempt < attempts) await Bun.sleep(pauseMs)
    }
    throw new Error(`${baseUrl}/api/email/subscribe failed after ${attempts} attempts: ${lastFailure}`)
  }

  if (contract.subscribe) await assertSubscribeWorks()

  async function assertSignInWorks(): Promise<string | null> {
    const signIn = contract.signIn
    if (!signIn) return null

    const email = process.env.SMOKE_EMAIL
    const password = process.env.SMOKE_PASSWORD

    if (!email || !password) {
      console.log(`::warning title=Sign-in not verified::${baseUrl} deployed without exercising sign-in. Set the SMOKE_EMAIL and SMOKE_PASSWORD repository secrets to turn this leg on.`)
      return null
    }

    const headers: Record<string, string> = { 'content-type': 'application/json', 'accept': 'application/json' }

    const cookiesOf = (res: Response): string[] => {
      const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : []
      if (list.length > 0) return list
      const single = res.headers.get('set-cookie')
      return single ? [single] : []
    }

    if (signIn.csrf) {
      const page = await fetch(`${baseUrl}/login`, { signal: AbortSignal.timeout(15_000) })
      const csrfCookie = cookiesOf(page).find(c => /^\s*X-CSRF-Token=/i.test(c)) || ''
      const token = /^\s*X-CSRF-Token=([^;\s]+)/i.exec(csrfCookie)?.[1]
      if (!token) throw new Error(`GET /login issued no X-CSRF-Token cookie, so the sign-in leg cannot post to ${signIn.path}.`)
      headers['X-CSRF-Token'] = decodeURIComponent(token)
      headers.cookie = `X-CSRF-Token=${token}`
    }

    const response = await fetch(`${baseUrl}${signIn.path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ email, password }),
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    })

    if (response.status !== 200) {
      throw new Error(
        `POST ${signIn.path} returned ${response.status}, expected 200. `
        + `401 means the smoke credentials are wrong, 403 a CSRF mismatch, `
        + `429 that the rate limit was already spent, 5xx that the app cannot reach its own database.`,
      )
    }

    const allCookies = cookiesOf(response)
    const authCookie = allCookies.find(c => /^\s*auth-token=/.test(c)) || ''
    if (!authCookie) {
      throw new Error(`POST ${signIn.path} answered 200 but set no auth-token cookie. Set-Cookie was: ${allCookies.join(' | ').slice(0, 200) || '(absent)'}`)
    }

    const requiredAttributes = ['HttpOnly', 'Path=/', 'SameSite']
    if (baseUrl.startsWith('https://'))
      requiredAttributes.push('Secure')
    const missing = requiredAttributes
      .filter(attribute => !new RegExp(`(?:^|;\\s*)${attribute}`, 'i').test(authCookie))
    if (missing.length)
      throw new Error(`The deployed auth-token cookie is missing ${missing.join(', ')}. Set-Cookie was: ${authCookie.slice(0, 200)}`)
    if (!/(?:^|;\s*)Max-Age=[1-9]\d*/i.test(authCookie))
      throw new Error(`The deployed auth-token cookie carries no positive Max-Age, so the session dies with the tab. Set-Cookie was: ${authCookie.slice(0, 200)}`)

    return extractAuthCookiePair(authCookie)
  }

  const sessionCookie = await assertSignInWorks()
  if (sessionCookie) {
    try {
      if (contract.authenticatedPath) {
        const authed = await fetch(`${baseUrl}${contract.authenticatedPath}`, {
          headers: { accept: 'text/html', cookie: sessionCookie },
          redirect: 'manual',
          signal: AbortSignal.timeout(15_000),
        })
        if (authed.status !== 200) {
          throw new Error(
            `Authenticated GET ${contract.authenticatedPath} with issued session cookie returned ${authed.status}, expected 200.`,
          )
        }
        const authedHtml = await authed.text()
        if (!/<main\b/i.test(authedHtml))
          throw new Error(`Authenticated GET ${contract.authenticatedPath} did not render a <main> region.`)
        if (/Sign in required/i.test(authedHtml))
          throw new Error(`Authenticated GET ${contract.authenticatedPath} rendered the signed-out fallback instead of the signed-in view.`)
      }
      console.log('  sign-in verified: session issued, cookie is well formed, and authenticated route accepted it.')
    }
    finally {
      // Revoke the smoke session token so deploys do not leak live 7-day tokens in production.
      await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: {
          cookie: sessionCookie,
          origin: baseUrl,
        },
        signal: AbortSignal.timeout(10_000),
      }).catch(() => {})
    }
  }

  const robots = await readWithRetry('/robots.txt')
  if (robots.includes('http://localhost')) throw new Error('Deployed robots.txt contains a localhost URL.')
  if (!robots.includes(new URL(baseUrl).hostname)) throw new Error(`Deployed robots.txt does not name ${new URL(baseUrl).hostname}.`)

  console.log(`Deployment smoke passed for ${baseUrl}: homepage, login, extra pages, auth boundary, robots metadata, and no unresolved stx expressions are live.`)
}

if (import.meta.main)
  await main()
