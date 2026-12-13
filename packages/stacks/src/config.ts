import type { ModelDescription } from './types'

export interface ReportsHQConfig {
  /** The models this application will report on. The allowlist. */
  models: Record<string, ModelDescription>

  /** The licence key, checked offline and never sent anywhere. */
  license?: string | null

  /** The zone buckets are computed in. */
  timezone?: string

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

export function resolveConfig(config: ReportsHQConfig): ResolvedReportsHQConfig {
  const timezone = typeof config.timezone === 'string' && config.timezone.trim()
    ? config.timezone.trim()
    : defaults.timezone

  return {
    models: config.models,
    license: config.license ?? null,
    timezone,
    routes: {
      enabled: config.routes?.enabled ?? defaults.routes.enabled,
      prefix: config.routes?.prefix ?? defaults.routes.prefix,
      middleware: [...(config.routes?.middleware ?? defaults.routes.middleware)],
      shareMiddleware: [...(config.routes?.shareMiddleware ?? defaults.routes.shareMiddleware)],
    },
    api: {
      enabled: config.api?.enabled ?? defaults.api.enabled,
      prefix: config.api?.prefix ?? defaults.api.prefix,
      middleware: [...(config.api?.middleware ?? defaults.api.middleware)],
    },
  }
}
