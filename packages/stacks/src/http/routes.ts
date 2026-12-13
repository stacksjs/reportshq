import type { RunRange } from '../types'
import type { Handlers, LayoutItem } from './handlers'
import { BadRequest, NotFound, ReadOnly } from './handlers'

export interface RouteDescription {
  method: 'get' | 'post' | 'delete'
  path: string
  name: string
  /** Whether this one is meant to be reachable without a session. */
  public?: boolean
  handle: (context: { params?: Record<string, string>, body?: any, query?: Record<string, string> }) => Promise<unknown>
}

function param(params: Record<string, string> | undefined, key: string): string {
  const value = params?.[key]
  if (typeof value !== 'string' || value.length === 0)
    throw new NotFound(`Missing route parameter '${key}'.`)
  return value
}

function blockIdParam(params: Record<string, string> | undefined): number {
  const raw = param(params, 'block')
  if (!/^\d+$/.test(raw))
    throw new NotFound(`Invalid block id '${raw}'.`)
  return Number(raw)
}

function rangeFromQuery(query: Record<string, string> | undefined): RunRange | undefined {
  if (!query)
    return undefined
  const from = typeof query.from === 'string' && query.from.trim() ? query.from.trim() : undefined
  const to = typeof query.to === 'string' && query.to.trim() ? query.to.trim() : undefined
  return from || to ? { from, to } : undefined
}

export function reportRoutes(handlers: Handlers): RouteDescription[] {
  return [
    {
      method: 'get',
      path: '/',
      name: 'reportshq.index',
      handle: async () => handlers.index(),
    },
    {
      // Before `/{slug}`, or a report called "schema" is unreachable.
      method: 'get',
      path: '/schema',
      name: 'reportshq.schema',
      handle: async () => handlers.schema(),
    },
    {
      method: 'get',
      path: '/{slug}/download/{format}',
      name: 'reportshq.download',
      handle: async ({ params, query }) => {
        const range = rangeFromQuery(query)
        return range
          ? handlers.download(param(params, 'slug'), param(params, 'format'), range)
          : handlers.download(param(params, 'slug'), param(params, 'format'))
      },
    },
    {
      method: 'get',
      path: '/{slug}/draft',
      name: 'reportshq.draft',
      handle: async ({ params, query }) => {
        const range = rangeFromQuery(query)
        return range
          ? handlers.show(param(params, 'slug'), false, range)
          : handlers.show(param(params, 'slug'), false)
      },
    },
    {
      method: 'post',
      path: '/{slug}/blocks',
      name: 'reportshq.blocks.add',
      handle: async ({ params, body }) => handlers.addBlock(param(params, 'slug'), String(body?.kind ?? '')),
    },
    {
      method: 'post',
      path: '/{slug}/blocks/{block}',
      name: 'reportshq.blocks.save',
      handle: async ({ params, body }) => handlers.saveBlock(param(params, 'slug'), blockIdParam(params), body ?? {}),
    },
    {
      method: 'delete',
      path: '/{slug}/blocks/{block}',
      name: 'reportshq.blocks.delete',
      handle: async ({ params }) => handlers.removeBlock(param(params, 'slug'), blockIdParam(params)),
    },
    {
      method: 'post',
      path: '/{slug}/blocks/{block}/delete',
      name: 'reportshq.blocks.remove',
      handle: async ({ params }) => handlers.removeBlock(param(params, 'slug'), blockIdParam(params)),
    },
    {
      method: 'post',
      path: '/{slug}/publish',
      name: 'reportshq.publish',
      handle: async ({ params }) => handlers.publish(param(params, 'slug')),
    },
    {
      method: 'post',
      path: '/{slug}/layout',
      name: 'reportshq.layout',
      handle: async ({ params, body }) => {
        const candidate = body?.layout ?? body?.blocks
        if (!Array.isArray(candidate))
          throw new BadRequest('Layout payload must provide a layout or blocks array.')
        const items = candidate as LayoutItem[]
        const hasMoved = body?.moved !== undefined && body?.moved !== null && body?.moved !== ''
        const moved = hasMoved ? Number(body.moved) : undefined
        return moved !== undefined && Number.isInteger(moved)
          ? handlers.saveLayout(param(params, 'slug'), items, moved)
          : handlers.saveLayout(param(params, 'slug'), items)
      },
    },
    {
      method: 'get',
      path: '/{slug}',
      name: 'reportshq.show',
      handle: async ({ params, query }) => {
        const range = rangeFromQuery(query)
        return range
          ? handlers.show(param(params, 'slug'), true, range)
          : handlers.show(param(params, 'slug'), true)
      },
    },
  ]
}

/** A refusal the application can turn into a 404. */
export function isNotFound(error: unknown): error is NotFound {
  return error instanceof NotFound
}

/** A write refusal the application can turn into a 403 or 405. */
export function isReadOnly(error: unknown): error is ReadOnly {
  return error instanceof ReadOnly
}

/** A malformed request error the application can turn into a 400. */
export function isBadRequest(error: unknown): error is BadRequest {
  return error instanceof BadRequest
}
