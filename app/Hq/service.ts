import type { HqService } from '@stacksjs/hq/service'
import type { AppLicense, HqUser, LicenseStore } from './adapter'
import process from 'node:process'
import { db, getDatabaseDialect, lockRow, readCommittedTransactionOptions, sqlDateTime, sqlHelpers } from '@stacksjs/database/runtime'
import { createHqService, sqlConnectCodeStore } from '@stacksjs/hq/service'
import { log } from '@stacksjs/logging'
import { appOrigin } from '../Support/origin'
import { applicationLimitMessage, createReportshqAdapter } from './adapter'

/**
 * The HQ service wired to this app's database. routes/hq.ts mounts its two
 * endpoints and the approve page (resources/views/cli/connect.stx) calls
 * `describeApproval`. The tables behind it are `licenses`
 * (app/Models/License.ts) and `hq_connect_codes` (app/Models/HqConnectCode.ts).
 */

function toLicense(row: Record<string, unknown> | null | undefined): AppLicense | null {
  if (!row)
    return null
  return {
    id: Number(row.id),
    ownerId: Number(row.user_id),
    application: String(row.application ?? ''),
    key: String(row.license_key ?? ''),
  }
}

function resolveHqDialect(): 'postgres' | 'mysql' | 'sqlite' {
  const dialect = String(getDatabaseDialect()).toLowerCase()
  if (dialect === 'postgres' || dialect === 'postgresql')
    return 'postgres'
  if (dialect === 'mysql' || dialect === 'mariadb')
    return 'mysql'
  return 'sqlite'
}

function ph(index: number): string {
  return sqlHelpers(getDatabaseDialect()).param(index)
}

function isUniqueConstraintError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  const code = (error as { code?: string, errno?: number } | null)?.code
  return code === '23505'
    || code === 'ER_DUP_ENTRY'
    || code === 'SQLITE_CONSTRAINT_UNIQUE'
    || /unique constraint|duplicate key|duplicate entry/i.test(message)
}

function resolveConfirmationSecret(): string | undefined {
  const secret = (process.env.HQ_CONNECT_SECRET || process.env.APP_KEY || '').trim()
  if (secret)
    return secret

  const appEnv = (process.env.APP_ENV ?? '').trim().toLowerCase()
  if (appEnv !== 'local' && appEnv !== 'development' && appEnv !== 'dev' && appEnv !== 'test' && appEnv !== 'testing')
    log.error('[hq] Neither HQ_CONNECT_SECRET nor APP_KEY is set; CLI confirmation codes will use an ephemeral per-process secret.')

  return undefined
}

async function withOwnerTransaction<T>(ownerId: number, fn: () => Promise<T>): Promise<T> {
  return await db.transaction(async (tx) => {
    // Acquire the owner row lock on Postgres/MySQL (FOR UPDATE); on SQLite,
    // readCommittedTransactionOptions() uses IMMEDIATE mode to serialize writers.
    await lockRow(tx, 'users', { id: ownerId })
    return await fn()
  }, readCommittedTransactionOptions())
}

export const sqlLicenseStore: LicenseStore = {
  async findOwnedByApplication(ownerId, application) {
    // lower() on both sides, and oldest first: two names that differ only in
    // case are one application, and there is at most one row in practice.
    return toLicense((await db.unsafe(
      `SELECT id, user_id, application, license_key FROM licenses WHERE user_id = ${ph(1)} AND lower(application) = lower(${ph(2)}) ORDER BY id ASC LIMIT 1`,
      [ownerId, application.trim()],
    ))?.[0])
  },
  async countOwned(ownerId) {
    const row = (await db.unsafe(`SELECT COUNT(*) AS total FROM licenses WHERE user_id = ${ph(1)}`, [ownerId]))?.[0] as { total?: number | string | bigint } | undefined
    return Number(row?.total ?? 0)
  },
  async create(license) {
    // Neither column is fillable on the model, so the row is written here,
    // the one place that issues a licence.
    // Use conflict-ignoring INSERT so a concurrent unique-constraint collision
    // inside a PostgreSQL transaction never transitions it to aborted (25P02).
    const appName = license.application.trim()
    const dialect = resolveHqDialect()
    const insertSql = dialect === 'mysql'
      ? `INSERT IGNORE INTO licenses (user_id, application, license_key, created_at) VALUES (${ph(1)}, ${ph(2)}, ${ph(3)}, ${ph(4)})`
      : `INSERT INTO licenses (user_id, application, license_key, created_at) VALUES (${ph(1)}, ${ph(2)}, ${ph(3)}, ${ph(4)}) ON CONFLICT DO NOTHING`

    try {
      await db.unsafe(insertSql, [license.ownerId, appName, license.key, sqlDateTime()])
    }
    catch (error) {
      if (!isUniqueConstraintError(error))
        throw error
    }

    const created = toLicense((await db.unsafe(`SELECT id, user_id, application, license_key FROM licenses WHERE license_key = ${ph(1)} LIMIT 1`, [license.key]))?.[0])
    if (created)
      return created

    const existing = await sqlLicenseStore.findOwnedByApplication(license.ownerId, appName)
    if (existing)
      return existing

    throw new Error('The licence was not stored.')
  },
}

/** Every licence an account holds, oldest first. For the account page. */
export async function licensesOwnedBy(ownerId: number): Promise<AppLicense[]> {
  const rows = await db.unsafe(`SELECT id, user_id, application, license_key FROM licenses WHERE user_id = ${ph(1)} ORDER BY id ASC`, [ownerId]) as Record<string, unknown>[] | undefined
  return (rows ?? []).map(row => toLicense(row)!).filter(Boolean)
}

/** The account's plan, as the user row holds it (app/Models/User.ts). */
export async function tierOf(ownerId: number): Promise<string | null> {
  const row = (await db.unsafe(`SELECT plan FROM users WHERE id = ${ph(1)}`, [ownerId]))?.[0] as { plan?: string | null } | undefined
  return row?.plan ?? null
}

let service: HqService<HqUser> | undefined
let serviceDialect: 'postgres' | 'mysql' | 'sqlite' | undefined
let serviceSecret: string | undefined

/**
 * The service, built on first use rather than at module load: the code store
 * spells its placeholders per dialect, and which database this process is on
 * is only settled once the app's own config has been layered in.
 */
export function hq(): HqService<HqUser> {
  const dialect = resolveHqDialect()
  const confirmationSecret = resolveConfirmationSecret()
  if (!service || serviceDialect !== dialect || serviceSecret !== confirmationSecret) {
    serviceDialect = dialect
    serviceSecret = confirmationSecret
    service = createHqService(createReportshqAdapter({
      licenses: sqlLicenseStore,
      codes: sqlConnectCodeStore(db, { dialect }),
      origin: appOrigin,
      tierOf,
      withOwnerTransaction,
    }), confirmationSecret ? { confirmationSecret } : undefined)
  }
  return service
}

export interface PendingApproval {
  /** The application name the caller asked to connect. Chosen by the caller, not by this account. */
  app: string
  /** True when this account already holds a licence for an application of that name. Approving hands that same licence over. */
  existing: boolean
  /** Why this account cannot license another application, when it cannot. */
  refusal: string | null
}

/**
 * What the approve page shows a signed-in person about a pending code. `null`
 * for an unknown, expired or already approved one.
 */
export async function describeApproval(code: string, userId: number): Promise<PendingApproval | null> {
  const described = await hq().describeConnect(code)
  if (!described)
    return null
  const existing = await sqlLicenseStore.findOwnedByApplication(userId, described.app) !== null
  return {
    app: described.app,
    existing,
    refusal: existing ? null : applicationLimitMessage(await tierOf(userId), await sqlLicenseStore.countOwned(userId)),
  }
}
