/**
 * Verify every model and report block in `config/reportshq.ts` against the
 * semantic compiler and (unless `--no-db` is passed) the live database schema.
 *
 * Designed to run in CI right after `buddy migrate --force` so a column rename
 * or dropped table fails the pull request instead of breaking a report tile in
 * production.
 */
import type { CheckableReport, Db, StoredBlock } from '@reportshq/stacks'
import { checkReports } from '@reportshq/stacks'
import { db } from '@stacksjs/database/runtime'
import { getCompiler, registry, resolveDialect } from '../app/Support/reports'
import { reports } from '../config/reportshq'

async function main(): Promise<void> {
  const skipDb = process.argv.includes('--no-db')
  const dialect = resolveDialect()
  const compiler = getCompiler()

  const checkable: CheckableReport[] = reports.map(report => ({
    slug: report.slug,
    name: report.name,
    blocks: report.blocks as StoredBlock[],
  }))

  const result = await checkReports({
    registry,
    compiler,
    reports: checkable,
    ...(skipDb ? {} : { db: db as unknown as Db, dialect }),
  })

  if (!result.ok) {
    console.error(`[reports:check] FAILED (${result.issues.length} issue(s))`)
    for (const issue of result.issues) {
      const scope = issue.block ? `${issue.report} / ${issue.block}` : issue.report
      console.error(`  [${issue.level}] ${scope}: ${issue.message}`)
    }
    process.exit(1)
  }

  const mode = skipDb ? 'compiler only' : `compiler + ${dialect} schema`
  console.log(
    `[reports:check] OK: ${result.checkedModels} model(s), ${result.checkedReports} report(s), ${result.checkedBlocks} block(s) verified (${mode}).`,
  )
}

if (import.meta.main) {
  await main()
}
