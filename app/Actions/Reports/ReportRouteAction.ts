import { Action } from '@stacksjs/actions/runtime'
import { isNotFound } from '@reportshq/stacks'
import { response } from '@stacksjs/router'

export interface ReportRouteDescription {
  name: string
  method: 'get' | 'post' | 'put' | 'patch' | 'delete'
  path: string
  handle: (context: { params: Record<string, unknown>, body: unknown }) => Promise<unknown>
}

export function reportRouteAction(description: ReportRouteDescription) {
  return new Action({
    name: `Report ${description.name}`,
    method: description.method.toUpperCase() as 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    apiResponse: false,

    async handle(request) {
      try {
        const result = await description.handle({
          params: (request?.params ?? {}) as Record<string, unknown>,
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
