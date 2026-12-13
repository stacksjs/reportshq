/**
 * Fails unless the database this process resolves has every migration in
 * the release applied and in effect.
 *
 * WHY
 *
 * A deploy used to say nothing about its migrations. In the Stacks 0.75.755
 * bump (2026-12-01) one app's box printed "Nothing to migrate" without naming
 * the new file, another printed no migrate output at all, and the only proof
 * the tables existed was a signup working afterwards. statushq once shipped
 * six deploys in a row whose migrate step had failed, all green. A schema
 * that is behind the code is a 500 waiting for its first request.
 *
 * WHAT IT CHECKS
 *
 * `buddy migrate:status --json` compares the migration files, the ledger and
 * the live schema. This reads that audit and fails on:
 *
 *   - pending   a file in the release that the database has not applied
 *   - stranded  applied to the schema but missing from the ledger
 *   - partial   some of a migration's effects present, some missing
 *   - reverted  recorded as applied, but its effects are gone
 *   - an audit that could not run, or a dialect it cannot audit
 *   - the wrong corpus: a postgres database audited against the flat
 *     sqlite files when database/migrations/postgres exists
 *
 * NOT ON `migrate:status`'s OWN EXIT CODE. That exits 1 on any ledger row
 * whose file is gone, and five of the six HQ production ledgers carry such
 * rows from migrations renamed long ago, so gating on it would refuse every
 * deploy. Those rows are printed here, and never fail.
 *
 * WHERE IT RUNS
 *
 * In the box's preStart after `buddy migrate`, where the app migrates there:
 * ts-cloud runs preStart before it switches the release live, so a failure
 * here keeps the previous release serving. And from CI after the deploy,
 * over SSH, because preStart output never reaches the CI log: that copy is
 * the one that says in the run what the database holds.
 *
 * Read-only. It never runs a migration or repairs the ledger.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export interface Entry { file: string, status: string }
export interface Audit {
  supported: boolean
  dialect: string
  dir: string
  entries: Entry[]
  orphans: { migration: string }[]
  gated: unknown[]
}

function isAuditPayload(raw: unknown): raw is Audit {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false
  const obj = raw as Record<string, unknown>
  if (typeof obj.supported !== 'boolean') return false
  if (typeof obj.dialect !== 'string') return false
  if (typeof obj.dir !== 'string') return false
  if (!Array.isArray(obj.entries)) return false
  if (!obj.entries.every(entry => entry && typeof entry === 'object' && typeof (entry as Entry).file === 'string' && typeof (entry as Entry).status === 'string'))
    return false
  if (!Array.isArray(obj.orphans)) return false
  if (!Array.isArray(obj.gated)) return false
  return true
}

/**
 * Scan every balanced top-level `{...}` JSON object in stdout and return the
 * last one that matches the `migrate:status --json` Audit schema. Preload logs
 * (for example structured JSON log lines) can emit earlier objects before the
 * audit payload is printed.
 */
export function extractAuditJson(text: string): Audit {
  const candidates: string[] = []
  let depth = 0
  let start = -1
  let inString = false
  let escaped = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      if (depth > 0) inString = true
    }
    else if (ch === '{') {
      if (depth === 0) start = i
      depth++
    }
    else if (ch === '}' && depth > 0) {
      depth--
      if (depth === 0 && start !== -1) {
        candidates.push(text.slice(start, i + 1))
        start = -1
      }
    }
  }

  if (candidates.length === 0)
    throw new Error(depth > 0 ? 'unterminated JSON object in output' : 'no JSON in its output')

  let lastParseError: string | null = null
  for (let i = candidates.length - 1; i >= 0; i--) {
    try {
      const parsed = JSON.parse(candidates[i]!) as unknown
      if (isAuditPayload(parsed)) return parsed
    }
    catch (error) {
      lastParseError = error instanceof Error ? error.message : String(error)
    }
  }

  throw new Error(lastParseError ? `invalid JSON payload (${lastParseError})` : 'no valid migration audit payload in output')
}

function fail(message: string): never {
  console.error(`migrations: FAILED - ${message}`)
  process.exit(1)
}

async function main(): Promise<void> {
  const cli = join(process.cwd(), 'node_modules/@stacksjs/buddy/dist/cli.js')

  const proc = Bun.spawn(['bun', cli, 'migrate:status', '--json'], {
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [out, err] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ])
  await proc.exited

  let audit: Audit
  try {
    audit = extractAuditJson(out)
  }
  catch (e) {
    const tail = (err || out).trim().split('\n').slice(-8).join('\n')
    fail(`\`buddy migrate:status --json\` did not produce an audit (${(e as Error).message}, exit ${proc.exitCode}):\n${tail}`)
  }

  if (!audit.supported)
    fail(`the "${audit.dialect}" dialect cannot be audited, so nothing here proves the schema is current`)

  const corpus = join(process.cwd(), 'database/migrations', audit.dialect)
  if (existsSync(corpus) && audit.dir !== corpus)
    fail(`a ${audit.dialect} database was audited against ${audit.dir}, not ${corpus}`)

  const files = (status: string) => audit.entries.filter(e => e.status === status).map(e => e.file).sort()
  const applied = files('applied')
  const unverifiable = files('unverifiable')
  const pending = files('pending')
  const broken = [
    ...files('stranded').map(f => `${f} (stranded: in the schema, not in the ledger)`),
    ...files('partial').map(f => `${f} (partial: some effects missing)`),
    ...files('reverted').map(f => `${f} (reverted: recorded, but its effects are gone)`),
  ]
  const newest = [...applied, ...unverifiable].sort().at(-1) ?? 'none'

  console.log(`migrations: ${audit.dialect}, ${audit.dir.replace(`${process.cwd()}/`, '')}`)
  console.log(`  ${applied.length + unverifiable.length} applied, ${pending.length} pending, ${broken.length} broken; newest applied: ${newest}`)
  if (audit.gated.length)
    console.log(`  ${audit.gated.length} skipped because their feature is disabled`)
  if (audit.orphans.length) {
    const names = audit.orphans.map(o => o.migration)
    console.log(`  ${names.length} ledger row(s) with no file on disk, from renamed or removed migrations (not a failure): ${names.slice(0, 3).join(', ')}${names.length > 3 ? `, +${names.length - 3} more` : ''}`)
  }

  if (pending.length || broken.length) {
    for (const f of pending) console.error(`  pending: ${f}`)
    for (const f of broken) console.error(`  broken:  ${f}`)
    fail(`${pending.length} pending and ${broken.length} broken migration(s); the schema does not match this release`)
  }
}

if (import.meta.main)
  await main()
