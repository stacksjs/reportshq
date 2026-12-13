import type { RouteDescription } from '@reportshq/stacks'
import { Action } from '@stacksjs/actions/runtime'
import { isBadRequest, isNotFound, isReadOnly } from '@reportshq/stacks'
import { response } from '@stacksjs/router'
import { readStrictJsonBody } from '../../Support/http'

const PRIVATE_HEADERS = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
}

function readQuery(request: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  const req = request as { query?: unknown, url?: string }
  if (req?.query && typeof req.query === 'object') {
    if (typeof (req.query as URLSearchParams).forEach === 'function') {
      ;(req.query as URLSearchParams).forEach((value, key) => {
        if (value !== '')
          out[key] = value
      })
      return out
    }
    for (const [key, value] of Object.entries(req.query as Record<string, unknown>)) {
      const first = Array.isArray(value) ? value[0] : value
      if (first !== undefined && first !== null && first !== '')
        out[key] = String(first)
    }
    if (Object.keys(out).length > 0)
      return out
  }
  if (typeof req?.url === 'string' && req.url.includes('?')) {
    try {
      const parsed = new URL(req.url, 'http://localhost')
      parsed.searchParams.forEach((value, key) => {
        if (value !== '')
          out[key] = value
      })
    }
    catch {
      // Ignore synthetic non-URL request strings in tests.
    }
  }
  return out
}

/**
 * One report route, as `reportRoutes()` describes it. The package's own type,
 * so a change to what it hands a handler is a type error here and not a
 * mismatch found in production.
 */
export type ReportRouteDescription = RouteDescription

export function reportRouteAction(description: ReportRouteDescription) {
  return new Action({
    name: `Report ${description.name}`,
    method: description.method.toUpperCase() as 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    apiResponse: false,

    async handle(request) {
      try {
        let body: Record<string, unknown> = {}
        if (description.method !== 'get') {
          const parsed = await readStrictJsonBody(request as any)
          if (!parsed.ok)
            return response.json({ message: parsed.message }, { status: 400, headers: PRIVATE_HEADERS })
          body = parsed.body
        }

        const result = await description.handle({
          params: (request?.params ?? {}) as Record<string, string>,
          body,
          query: readQuery(request),
        })

        if (description.name === 'reportshq.download') {
          const { body: payload, headers } = result as { body: string | Uint8Array, headers: Record<string, string> }
          return new Response(payload as BodyInit, {
            headers: { ...PRIVATE_HEADERS, ...headers },
          })
        }

        return response.json(result as any, { status: 200, headers: PRIVATE_HEADERS })
      }
      catch (error) {
        if (isNotFound(error))
          return response.json({ message: (error as Error).message }, { status: 404, headers: PRIVATE_HEADERS })
        if (isBadRequest(error))
          return response.json({ message: (error as Error).message }, { status: 400, headers: PRIVATE_HEADERS })
        if (isReadOnly(error))
          return response.json({ message: (error as Error).message }, { status: 405, headers: PRIVATE_HEADERS })

        throw error
      }
    },
  })
}
