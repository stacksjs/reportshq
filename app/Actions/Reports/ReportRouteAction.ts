import type { RouteDescription } from '@reportshq/stacks'
import { Action } from '@stacksjs/actions/runtime'
import { isBadRequest, isNotFound, isReadOnly } from '@reportshq/stacks'
import { response } from '@stacksjs/router'
import { readBody } from '../Hq/shared'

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
        const body = description.method === 'get'
          ? {}
          : await readBody(request as any)

        const result = await description.handle({
          params: (request?.params ?? {}) as Record<string, string>,
          body,
        })

        if (description.name === 'reportshq.download') {
          const { body: payload, headers } = result as { body: string, headers: Record<string, string> }
          return new Response(payload, { headers })
        }

        return result as any
      }
      catch (error) {
        if (isNotFound(error))
          return response.json({ message: (error as Error).message }, 404)
        if (isBadRequest(error))
          return response.json({ message: (error as Error).message }, 400)
        if (isReadOnly(error))
          return response.json({ message: (error as Error).message }, 405)

        throw error
      }
    },
  })
}
