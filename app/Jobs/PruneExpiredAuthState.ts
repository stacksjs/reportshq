import { Auth } from '@stacksjs/auth'
import { db, getDatabaseDialect, sqlHelpers } from '@stacksjs/database/runtime'
import { log } from '@stacksjs/logging'
import { Job } from '@stacksjs/queue'

/**
 * Prunes expired HQ connect codes, revoked/expired OAuth access and refresh
 * tokens, and stale password resets so auth tables stay bounded.
 */
export default new Job({
  name: 'PruneExpiredAuthState',
  description: 'Remove expired connect codes, access/refresh tokens, and password resets',
  handle: async () => {
    const nowMs = Date.now()
    const nowIso = new Date(nowMs).toISOString().slice(0, 19).replace('T', ' ')
    const dayAgoIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ')
    const sql = sqlHelpers(getDatabaseDialect())

    try {
      await db.unsafe(`DELETE FROM hq_connect_codes WHERE expires_at < ${sql.param(1)}`, [nowMs])
    }
    catch (error) {
      log.warn(`[scheduler] could not prune hq_connect_codes: ${error instanceof Error ? error.message : String(error)}`)
    }

    try {
      await Auth.pruneExpiredTokens()
      await Auth.pruneRevokedTokens()
    }
    catch (error) {
      log.warn(`[scheduler] could not prune oauth_access_tokens: ${error instanceof Error ? error.message : String(error)}`)
    }

    try {
      await db.unsafe(
        `DELETE FROM oauth_refresh_tokens WHERE revoked = ${sql.boolTrue} OR (expires_at IS NOT NULL AND expires_at < ${sql.param(1)})`,
        [nowIso],
      )
    }
    catch (error) {
      log.warn(`[scheduler] could not prune oauth_refresh_tokens: ${error instanceof Error ? error.message : String(error)}`)
    }

    try {
      await db.unsafe(
        `DELETE FROM password_resets WHERE (expires_at IS NOT NULL AND expires_at < ${sql.param(1)}) OR created_at < ${sql.param(2)}`,
        [nowIso, dayAgoIso],
      )
    }
    catch (error) {
      log.warn(`[scheduler] could not prune password_resets: ${error instanceof Error ? error.message : String(error)}`)
    }
  },
})
