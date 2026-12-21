import type { Dialect } from './types'
import type { Compiler, Db } from './compiler'
import type { StoredBlock } from './runner'
import type { Registry } from './semantic'
import { SemanticError } from './semantic'

export interface CheckableReport {
  slug: string
  name?: string
  timezone?: string
  blocks: StoredBlock[]
}

export interface ReportCheckIssue {
  report: string
  block?: string
  level: 'error' | 'warning'
  message: string
}

export interface ReportCheckResult {
  ok: boolean
  checkedReports: number
  checkedBlocks: number
  checkedModels: number
  issues: ReportCheckIssue[]
}

async function introspectTableColumns(db: Db, dialect: Dialect, table: string): Promise<Set<string> | null> {
  const parts = table.split('.')
  const schemaName = parts.length === 2 ? parts[0]! : undefined
  const tableName = parts.length === 2 ? parts[1]! : parts[0]!

  if (dialect === 'sqlite') {
    const safeName = tableName.replace(/"/g, '""')
    const rows = await db.unsafe(`PRAGMA table_info("${safeName}")`)
    if (!rows || rows.length === 0)
      return null
    return new Set(rows.map((r: any) => String(r.name)))
  }

  if (dialect === 'postgres') {
    const schema = schemaName ?? 'public'
    const rows = await db.unsafe(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2`,
      [schema, tableName],
    )
    if (!rows || rows.length === 0)
      return null
    return new Set(rows.map((r: any) => String(r.column_name)))
  }

  // MySQL
  const rows = schemaName
    ? await db.unsafe(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = ? AND table_name = ?`,
        [schemaName, tableName],
      )
    : await db.unsafe(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ?`,
        [tableName],
      )
  if (!rows || rows.length === 0)
    return null
  return new Set(rows.map((r: any) => String(r.column_name ?? r.COLUMN_NAME)))
}

/**
 * Static + optional live-schema verification for code-defined and DB reports.
 *
 * Designed to run in CI (`bun run reports:check`) so a schema migration that
 * renames or drops a column fails the PR instead of breaking a dashboard in
 * production.
 */
export async function checkReports(input: {
  registry: Registry
  compiler: Compiler
  reports: CheckableReport[]
  db?: Db
  dialect?: Dialect
  defaultTimezone?: string
}): Promise<ReportCheckResult> {
  const issues: ReportCheckIssue[] = []
  const modelKeys = input.registry.keys()

  // 1. Optional live database schema drift verification against every described model.
  if (input.db) {
    const dialect = input.dialect ?? 'sqlite'
    for (const modelKey of modelKeys) {
      const model = input.registry.model(modelKey)
      const cols = await introspectTableColumns(input.db, dialect, model.table)
      if (!cols) {
        issues.push({
          report: `model:${modelKey}`,
          level: 'error',
          message: `Table '${model.table}' described by model '${modelKey}' does not exist in the database.`,
        })
        continue
      }

      const verifyCol = (col: string, role: string) => {
        if (!cols.has(col)) {
          issues.push({
            report: `model:${modelKey}`,
            level: 'error',
            message: `${role} column '${col}' on model '${modelKey}' does not exist on table '${model.table}'.`,
          })
        }
      }

      for (const [mKey, m] of Object.entries(model.measures)) {
        if (m.column)
          verifyCol(m.column, `Measure '${mKey}'`)
      }
      for (const [dKey, col] of Object.entries(model.dimensions))
        verifyCol(col, `Dimension '${dKey}'`)
      for (const [tKey, entry] of Object.entries(model.time))
        verifyCol(typeof entry === 'string' ? entry : entry.column, `Time '${tKey}'`)
      if (model.softDeleteColumn)
        verifyCol(model.softDeleteColumn, 'softDeleteColumn')
      for (const col of Object.keys(model.where ?? {}))
        verifyCol(col, 'where scope')
      for (const col of model.drillThroughColumns ?? [])
        verifyCol(col, 'drillThroughColumns')
    }
  }

  // 2. Dry-compile every block of every report.
  let checkedBlocks = 0
  for (const report of input.reports) {
    const tz = report.timezone ?? input.defaultTimezone ?? 'UTC'
    for (let i = 0; i < report.blocks.length; i++) {
      const block = report.blocks[i]!
      checkedBlocks++
      const blockLabel = block.title ?? `block#${block.id ?? i + 1}`

      if (block.kind === 'note')
        continue

      if (!block.query) {
        issues.push({
          report: report.slug,
          block: blockLabel,
          level: 'error',
          message: `Non-note block '${blockLabel}' (${block.kind}) has no query.`,
        })
        continue
      }

      try {
        input.compiler.validate(block.query, tz)
      }
      catch (err) {
        issues.push({
          report: report.slug,
          block: blockLabel,
          level: 'error',
          message: err instanceof SemanticError ? err.message : String(err),
        })
      }
    }
  }

  return {
    ok: !issues.some(i => i.level === 'error'),
    checkedReports: input.reports.length,
    checkedBlocks,
    checkedModels: modelKeys.length,
    issues,
  }
}
