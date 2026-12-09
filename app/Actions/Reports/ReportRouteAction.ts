import { Action } from '@stacksjs/actions/runtime'
import type { RouteDescription } from '@reportshq/stacks'
import { isNotFound } from '@reportshq/stacks'
import { response } from '@stacksjs/router'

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
        const result = await description.handle({
          params: (request?.params ?? {}) as Record<string, string>,
          body: (request as { body?: unknown })?.body ?? {},
        })

        if (description.name === 'reportshq.download') {
          const { body, headers } = result as { body: string, headers: Record<string, string> }
          return new Response(body, { headers })
        }

        return result as any
      }
      catch (error) {
        if (isNotFound(error))
          return response.json({ message: (error as Error).message }, 404)

        throw error
      }
    },
  })
}
