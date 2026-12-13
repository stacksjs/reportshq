import { Auth } from '@stacksjs/auth'
import { db, getDatabaseDialect, sqlDateTime, sqlHelpers } from '@stacksjs/database/runtime'
import { log } from '@stacksjs/logging'
import { Job } from '@stacksjs/queue'

/**
 * Prunes expired HQ connect codes, revoked/expired OAuth access and refresh
 * tokens, password resets, and auxiliary auth challenge/session tables so auth
 * state stays bounded across SQLite and PostgreSQL.
 */
export default new Job({
  name: 'PruneExpiredAuthState',
  description: 'Remove expired connect codes, access/refresh tokens, password resets, and auth challenges',
  handle: async () => {
    const nowMs = Date.now()
    // Use sqlDateTime() ('YYYY-MM-DDTHH:mm:ss.sss') so SQLite TEXT comparisons
    // match the exact ISO 'T' format written by @stacksjs/auth.
    const nowSql = sqlDateTime(new Date(nowMs))
    const dayAgoSql = sqlDateTime(new Date(nowMs - 24 * 60 * 60 * 1000))
    const sql = sqlHelpers(getDatabaseDialect())

    const safePrune = async (label: string, query: string, bindings: unknown[]): Promise<void> => {
      try {
        await db.unsafe(query, bindings)
      }
      catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        if (/no such table|does not exist|doesn't exist/i.test(message))
          return
        log.warn(`[scheduler] could not prune ${label}: ${message}`)
      }
    }

    await safePrune('hq_connect_codes', `DELETE FROM hq_connect_codes WHERE expires_at < ${sql.param(1)}`, [nowMs])

    try {
      await Auth.pruneExpiredTokens()
      await Auth.pruneRevokedTokens()
    }
    catch (error) {
      log.warn(`[scheduler] could not prune oauth_access_tokens: ${error instanceof Error ? error.message : String(error)}`)
    }

    await safePrune(
      'oauth_refresh_tokens',
      `DELETE FROM oauth_refresh_tokens WHERE revoked = ${sql.boolTrue} OR (expires_at IS NOT NULL AND expires_at < ${sql.param(1)})`,
      [nowSql],
    )

    await safePrune(
      'password_resets',
      `DELETE FROM password_resets WHERE (expires_at IS NOT NULL AND expires_at < ${sql.param(1)}) OR created_at < ${sql.param(2)}`,
      [nowSql, dayAgoSql],
    )

    for (const table of [
      'two_factor_challenges',
      'two_factor_pending_secrets',
      'auth_browser_sessions',
      'passkey_ceremonies',
      'webauthn_challenges',
      'email_verifications',
      'oauth_flows',
    ]) {
      await safePrune(
        table,
        `DELETE FROM ${table} WHERE expires_at IS NOT NULL AND expires_at < ${sql.param(1)}`,
        [nowSql],
      )
    }
  },
})
