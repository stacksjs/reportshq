import type { Handlers, ReportStore, StoredBlock } from '@reportshq/stacks'
import { Compiler, createHandlers, Registry, Runner } from '@reportshq/stacks'
import { config } from '@stacksjs/config'
import { db } from '@stacksjs/database'
import { models, reports } from '../../config/reportshq'

export type ReportDialect = 'sqlite' | 'postgres' | 'mysql'

/**
 * This application's own reports, through our own package.
 *
 * The store is backed by config rather than tables so code-defined reports stay
 * read-only and reviewed in git. The compiler dialect and default timezone are
 * resolved lazily on first use so production PostgreSQL never runs SQLite SQL.
 */
const registry = new Registry(models)

function resolveDialect(): ReportDialect {
  const configured = String(config.database?.default ?? '').toLowerCase()
  if (configured === 'postgres' || configured === 'postgresql')
    return 'postgres'
  if (configured === 'mysql' || configured === 'mariadb')
    return 'mysql'
  return 'sqlite'
}

function resolveTimezone(): string {
  return String(config.app?.timezone || 'UTC')
}

const store: ReportStore = {
  async list() {
    return reports.map(({ id, name, slug, description, status }) => ({ id, name, slug, description, status }))
  },

  async find(slug: string) {
    const found = reports.find(report => report.slug === slug)

    return found ? { id: found.id, name: found.name, slug: found.slug, description: found.description } : null
  },

  async blocks(reportId: number) {
    // Published and draft are the same thing here: a report defined in code has
    // no half-finished state, because the pull request is the draft.
    return (reports.find(report => report.id === reportId)?.blocks ?? []) as StoredBlock[]
  },

  async saveLayout() {
    throw new Error('Reports are defined in config/reportshq.ts and are not edited from the browser.')
  },
}

let cachedDialect: ReportDialect | undefined
let cachedRunner: Runner | undefined
let cachedHandlers: Handlers | undefined

function ensureBuilt(): { runner: Runner, handlers: Handlers } {
  const dialect = resolveDialect()
  if (!cachedHandlers || !cachedRunner || cachedDialect !== dialect) {
    cachedDialect = dialect
    cachedRunner = new Runner(new Compiler(registry, db as any, dialect))
    cachedHandlers = createHandlers(store, cachedRunner, registry, resolveTimezone())
  }
  return { runner: cachedRunner, handlers: cachedHandlers }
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

export { registry, resolveDialect }
