import type { Dialect, Handlers, ReportStore, StoredBlock } from '@reportshq/stacks'
import { Compiler, createHandlers, MemoryCacheStore, Registry, Runner } from '@reportshq/stacks'
import { config } from '@stacksjs/config'
import { db, getDatabaseDialect } from '@stacksjs/database/runtime'
import { log } from '@stacksjs/logging'
import { models, reports } from '../../config/reportshq'

export type ReportDialect = Dialect

/**
 * This application's own reports, through our own package.
 *
 * The store is backed by config rather than tables so code-defined reports stay
 * read-only and reviewed in git. The compiler dialect and default timezone are
 * resolved lazily on first use so production PostgreSQL never runs SQLite SQL.
 */
const registry = new Registry(models)
const queryCache = new MemoryCacheStore({ maxEntries: 256, ttlMs: 60_000 })

function resolveDialect(): ReportDialect {
  const configured = String(getDatabaseDialect() || config.database?.default || '').toLowerCase()
  if (configured === 'postgres' || configured === 'postgresql')
    return 'postgres'
  if (configured === 'mysql' || configured === 'mariadb' || configured === 'singlestore' || configured === 'vitess')
    return 'mysql'
  return 'sqlite'
}

function resolveTimezone(): string {
  return String(config.app?.timezone || 'UTC')
}

const store: ReportStore = {
  async list() {
    return reports.map(({ id, name, slug, description, status, filters }) => ({ id, name, slug, description, status, filters }))
  },

  async find(slug: string) {
    const found = reports.find(report => report.slug === slug)

    return found
      ? { id: found.id, name: found.name, slug: found.slug, description: found.description, filters: found.filters }
      : null
  },

  async blocks(reportId: number) {
    // Published and draft are the same thing here: a report defined in code has
    // no half-finished state, because the pull request is the draft.
    return (reports.find(report => report.id === reportId)?.blocks ?? []) as StoredBlock[]
  },
}

let cachedDialect: ReportDialect | undefined
let cachedTimezone: string | undefined
let cachedCompiler: Compiler | undefined
let cachedRunner: Runner | undefined
let cachedHandlers: Handlers | undefined

function ensureBuilt(): { compiler: Compiler, runner: Runner, handlers: Handlers } {
  const dialect = resolveDialect()
  const timezone = resolveTimezone()
  if (!cachedHandlers || !cachedRunner || !cachedCompiler || cachedDialect !== dialect || cachedTimezone !== timezone) {
    cachedDialect = dialect
    cachedTimezone = timezone
    cachedCompiler = new Compiler(registry, db as any, dialect)
    cachedRunner = new Runner(cachedCompiler, {
      cache: queryCache,
      cacheTtlMs: 60_000,
      onError: ({ id, error }) => {
        log.error(`[reports] block ${id} query failed: ${error instanceof Error ? error.message : String(error)}`)
      },
    })
    cachedHandlers = createHandlers(store, cachedRunner, registry, timezone)
  }
  return { compiler: cachedCompiler, runner: cachedRunner, handlers: cachedHandlers }
}

export function getCompiler(): Compiler {
  return ensureBuilt().compiler
}

/** Lazy proxy so dialect and timezone settle after app config loads. */
export const runner: Runner = new Proxy({} as Runner, {
  get(_target, prop) {
    const instance = ensureBuilt().runner as any
    const value = instance[prop]
    return typeof value === 'function' ? value.bind(instance) : value
  },
})

export const reportHandlers: Handlers = new Proxy({} as Handlers, {
  get(_target, prop) {
    const instance = ensureBuilt().handlers as any
    const value = instance[prop]
    return typeof value === 'function' ? value.bind(instance) : value
  },
})

export { queryCache, registry, resolveDialect }
