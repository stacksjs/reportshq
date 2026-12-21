import type { RunOptions, RunRange, ScopeMap } from '../types'
import type { Handlers, LayoutItem } from './handlers'
import { isDatePreset } from '../presets'
import { BadRequest, NotFound, ReadOnly } from './handlers'

export interface RouteDescription {
  method: 'get' | 'post' | 'delete'
  path: string
  name: string
  /** Whether this one is meant to be reachable without a session. */
  public?: boolean
  handle: (context: {
    params?: Record<string, string>
    body?: any
    query?: Record<string, string | string[] | undefined>
    scope?: ScopeMap
    viewer?: unknown
  }) => Promise<unknown>
}

function param(params: Record<string, string> | undefined, key: string): string {
  const value = params?.[key]
  if (typeof value !== 'string' || value.length === 0)
    throw new NotFound(`Missing route parameter '${key}'.`)
  return value
}

function positiveIntParam(params: Record<string, string> | undefined, key: string, label: string): number {
  const raw = param(params, key)
  if (!/^\d+$/.test(raw))
    throw new NotFound(`Invalid ${label} '${raw}'.`)
  const parsed = Number(raw)
  if (!Number.isSafeInteger(parsed) || parsed <= 0)
    throw new NotFound(`Invalid ${label} '${raw}'.`)
  return parsed
}

function firstQueryValue(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value
  if (typeof raw !== 'string')
    return undefined
  const trimmed = raw.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

function rangeFromQuery(query: Record<string, string | string[] | undefined> | undefined): RunRange | undefined {
  if (!query)
    return undefined
  const from = firstQueryValue(query.from)
  const to = firstQueryValue(query.to)
  const rawPreset = firstQueryValue(query.preset)
  const preset = isDatePreset(rawPreset) ? rawPreset : undefined
  if (!from && !to && !preset)
    return undefined
  return {
    from,
    to,
    ...(preset ? { preset } : {}),
  }
}

/** Extract report-level filters from `filter.<key>` or `filter[<key>]` query parameters. */
function filtersFromQuery(query: Record<string, string | string[] | undefined> | undefined): ScopeMap | undefined {
  if (!query)
    return undefined
  const out: ScopeMap = {}
  let count = 0
  for (const [key, raw] of Object.entries(query)) {
    let filterKey: string | null = null
    if (key.startsWith('filter.'))
      filterKey = key.slice('filter.'.length).trim()
    else if (key.startsWith('filter[') && key.endsWith(']'))
      filterKey = key.slice('filter['.length, -1).trim()
    if (!filterKey || !/^[A-Za-z_][\w$]*$/.test(filterKey))
      continue

    if (Array.isArray(raw)) {
      const vals = raw.map(v => v.trim()).filter(Boolean)
      if (vals.length > 0) {
        out[filterKey] = vals
        count++
      }
    }
    else if (typeof raw === 'string' && raw.trim()) {
      const trimmed = raw.trim()
      out[filterKey] = trimmed.includes(',') ? trimmed.split(',').map(v => v.trim()).filter(Boolean) : trimmed
      count++
    }
  }
  return count > 0 ? out : undefined
}

function runOptionsFromContext(context: {
  query?: Record<string, string | string[] | undefined>
  scope?: ScopeMap
  viewer?: unknown
}): RunOptions | undefined {
  const reportFilters = filtersFromQuery(context.query)
  const freshRaw = firstQueryValue(context.query?.fresh)
  const fresh = freshRaw === '1' || freshRaw === 'true'
  if (!reportFilters && !fresh && !context.scope && context.viewer === undefined)
    return undefined
  return {
    ...(context.scope ? { scope: context.scope } : {}),
    ...(context.viewer !== undefined ? { viewer: context.viewer } : {}),
    ...(reportFilters ? { reportFilters } : {}),
    ...(fresh ? { fresh: true } : {}),
  }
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
      // Public share link route (before `/{slug}`).
      method: 'get',
      path: '/shared/{token}',
      name: 'reportshq.shared',
      public: true,
      handle: async (context) => {
        const range = rangeFromQuery(context.query)
        const opts = runOptionsFromContext(context)
        return handlers.showShared(param(context.params, 'token'), range, opts)
      },
    },
    {
      method: 'delete',
      path: '/shares/{share}',
      name: 'reportshq.shares.revoke',
      handle: async ({ params }) => handlers.revokeShare(positiveIntParam(params, 'share', 'share id')),
    },
    {
      method: 'get',
      path: '/{slug}/download/{format}',
      name: 'reportshq.download',
      handle: async (context) => {
        const range = rangeFromQuery(context.query)
        const opts = runOptionsFromContext(context)
        return opts
          ? handlers.download(param(context.params, 'slug'), param(context.params, 'format'), range, true, opts)
          : range
            ? handlers.download(param(context.params, 'slug'), param(context.params, 'format'), range)
            : handlers.download(param(context.params, 'slug'), param(context.params, 'format'))
      },
    },
    {
      method: 'get',
      path: '/{slug}/draft',
      name: 'reportshq.draft',
      handle: async (context) => {
        const range = rangeFromQuery(context.query)
        const opts = runOptionsFromContext(context)
        return opts
          ? handlers.show(param(context.params, 'slug'), false, range, opts)
          : range
            ? handlers.show(param(context.params, 'slug'), false, range)
            : handlers.show(param(context.params, 'slug'), false)
      },
    },
    {
      method: 'get',
      path: '/{slug}/blocks/{block}/rows',
      name: 'reportshq.blocks.rows',
      handle: async (context) => {
        const range = rangeFromQuery(context.query)
        const opts = runOptionsFromContext(context)
        const rawLimit = firstQueryValue(context.query?.limit)
        const rawOffset = firstQueryValue(context.query?.offset)
        const dimVal = firstQueryValue(context.query?.dimensionValue ?? context.query?.dimension)
        const bucket = firstQueryValue(context.query?.bucket)
        return handlers.drillThrough(
          param(context.params, 'slug'),
          positiveIntParam(context.params, 'block', 'block id'),
          range,
          {
            ...(opts ?? {}),
            ...(dimVal !== undefined ? { dimensionValue: dimVal } : {}),
            ...(bucket !== undefined ? { bucket } : {}),
            ...(rawLimit && /^\d+$/.test(rawLimit) ? { limit: Number(rawLimit) } : {}),
            ...(rawOffset && /^\d+$/.test(rawOffset) ? { offset: Number(rawOffset) } : {}),
          },
        )
      },
    },
    {
      method: 'get',
      path: '/{slug}/shares',
      name: 'reportshq.shares.index',
      handle: async ({ params }) => handlers.listShares(param(params, 'slug')),
    },
    {
      method: 'post',
      path: '/{slug}/shares',
      name: 'reportshq.shares.create',
      handle: async ({ params, body }) => handlers.createShare(param(params, 'slug'), body ?? {}),
    },
    {
      method: 'get',
      path: '/{slug}/revisions',
      name: 'reportshq.revisions.index',
      handle: async ({ params }) => handlers.revisions(param(params, 'slug')),
    },
    {
      method: 'post',
      path: '/{slug}/revisions/{revision}/restore',
      name: 'reportshq.revisions.restore',
      handle: async ({ params }) =>
        handlers.restoreRevision(param(params, 'slug'), positiveIntParam(params, 'revision', 'revision id')),
    },
    {
      method: 'post',
      path: '/{slug}/blocks',
      name: 'reportshq.blocks.add',
      handle: async ({ params, body }) => {
        if (typeof body?.kind !== 'string')
          throw new BadRequest('A block kind string is required.')
        return handlers.addBlock(param(params, 'slug'), body.kind)
      },
    },
    {
      method: 'post',
      path: '/{slug}/blocks/{block}',
      name: 'reportshq.blocks.save',
      handle: async ({ params, body }) => handlers.saveBlock(param(params, 'slug'), positiveIntParam(params, 'block', 'block id'), body ?? {}),
    },
    {
      method: 'delete',
      path: '/{slug}/blocks/{block}',
      name: 'reportshq.blocks.delete',
      handle: async ({ params }) => handlers.removeBlock(param(params, 'slug'), positiveIntParam(params, 'block', 'block id')),
    },
    {
      method: 'post',
      path: '/{slug}/blocks/{block}/delete',
      name: 'reportshq.blocks.remove',
      handle: async ({ params }) => handlers.removeBlock(param(params, 'slug'), positiveIntParam(params, 'block', 'block id')),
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
        const rawMoved = body?.moved
        const hasMoved = rawMoved !== undefined && rawMoved !== null && rawMoved !== '' && typeof rawMoved !== 'boolean'
        const moved = hasMoved ? Number(rawMoved) : undefined
        return moved !== undefined && Number.isSafeInteger(moved)
          ? handlers.saveLayout(param(params, 'slug'), items, moved)
          : handlers.saveLayout(param(params, 'slug'), items)
      },
    },
    {
      method: 'get',
      path: '/{slug}',
      name: 'reportshq.show',
      handle: async (context) => {
        const range = rangeFromQuery(context.query)
        const opts = runOptionsFromContext(context)
        return opts
          ? handlers.show(param(context.params, 'slug'), true, range, opts)
          : range
            ? handlers.show(param(context.params, 'slug'), true, range)
            : handlers.show(param(context.params, 'slug'), true)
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
