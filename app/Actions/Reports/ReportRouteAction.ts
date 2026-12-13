import type { RouteDescription } from '@reportshq/stacks'
import { Action } from '@stacksjs/actions/runtime'
import { isBadRequest, isNotFound, isReadOnly } from '@reportshq/stacks'
import { response } from '@stacksjs/router'
import { readStrictJsonBody } from '../../Support/http'

const PRIVATE_HEADERS = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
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
        })

        if (description.name === 'reportshq.download') {
          const { body: payload, headers } = result as { body: string, headers: Record<string, string> }
          return new Response(payload, {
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
