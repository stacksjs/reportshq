import type { ModelDescription } from './types'

export interface ReportsHQConfig {
  /** The models this application will report on. The allowlist. */
  models: Record<string, ModelDescription>

  /** The licence key, checked offline and never sent anywhere. */
  license?: string | null

  /** The zone buckets are computed in. */
  timezone?: string

  /** Optional read-replica database connection name for heavy report queries. */
  readConnection?: string | null

  /** Query caching configuration for repeated dashboard loads. */
  cache?: {
    enabled?: boolean
    ttlSeconds?: number
  }

  routes?: {
    enabled?: boolean
    prefix?: string
    middleware?: string[]
    shareMiddleware?: string[]
  }

  api?: {
    enabled?: boolean
    prefix?: string
    middleware?: string[]
  }
}

export interface ResolvedReportsHQConfig {
  models: Record<string, ModelDescription>
  license: string | null
  timezone: string
  readConnection: string | null
  cache: {
    enabled: boolean
    ttlSeconds: number
  }
  routes: {
    enabled: boolean
    prefix: string
    middleware: string[]
    shareMiddleware: string[]
  }
  api: {
    enabled: boolean
    prefix: string
    middleware: string[]
  }
}

export const defaults: Omit<ResolvedReportsHQConfig, 'models' | 'license'> = {
  timezone: 'UTC',
  readConnection: null,
  cache: {
    enabled: false,
    ttlSeconds: 300,
  },
  routes: {
    enabled: true,
    prefix: '/reports',
    middleware: ['auth'],
    shareMiddleware: [],
  },
  api: {
    enabled: false,
    prefix: '/api/reportshq',
    middleware: ['auth'],
  },
}

function normalizeTimezone(value: unknown, fallback: string): string {
  if (typeof value !== 'string')
    return fallback
  const trimmed = value.trim()
  if (!trimmed)
    return fallback
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed }).format(new Date(0))
    return trimmed
  }
  catch {
    return fallback
  }
}

function normalizePrefix(value: unknown, fallback: string): string {
  if (typeof value !== 'string')
    return fallback
  const trimmed = value.trim().replace(/\/+$/, '')
  if (!trimmed)
    return fallback
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`
}

export function resolveConfig(config: ReportsHQConfig): ResolvedReportsHQConfig {
  const timezone = normalizeTimezone(config.timezone, defaults.timezone)
  const rawLicense = typeof config.license === 'string' ? config.license.trim() : ''

  const rawReadConn = typeof config.readConnection === 'string' ? config.readConnection.trim() : ''
  const rawTtl = config.cache?.ttlSeconds
  const ttlSeconds = typeof rawTtl === 'number' && Number.isFinite(rawTtl) && rawTtl > 0
    ? Math.max(1, Math.min(86_400, Math.floor(rawTtl)))
    : defaults.cache.ttlSeconds

  return {
    models: config.models,
    license: rawLicense || null,
    timezone,
    readConnection: rawReadConn || null,
    cache: {
      enabled: config.cache?.enabled ?? defaults.cache.enabled,
      ttlSeconds,
    },
    routes: {
      enabled: config.routes?.enabled ?? defaults.routes.enabled,
      prefix: normalizePrefix(config.routes?.prefix, defaults.routes.prefix),
      middleware: [...(config.routes?.middleware ?? defaults.routes.middleware)],
      shareMiddleware: [...(config.routes?.shareMiddleware ?? defaults.routes.shareMiddleware)],
    },
    api: {
      enabled: config.api?.enabled ?? defaults.api.enabled,
      prefix: normalizePrefix(config.api?.prefix, defaults.api.prefix),
      middleware: [...(config.api?.middleware ?? defaults.api.middleware)],
    },
  }
}
