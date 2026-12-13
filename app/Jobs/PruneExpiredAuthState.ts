import { config } from '@stacksjs/config'
import { db } from '@stacksjs/database'
import { log } from '@stacksjs/logging'
import { Job } from '@stacksjs/queue'

/**
 * Prunes expired HQ connect codes, revoked/expired OAuth access tokens, and
 * stale password reset tokens so auth tables stay bounded.
 */
export default new Job({
  name: 'PruneExpiredAuthState',
  description: 'Remove expired connect codes, access tokens, and password reset tokens',
  handle: async () => {
    const nowMs = Date.now()
    const nowIso = new Date(nowMs).toISOString().slice(0, 19).replace('T', ' ')
    const dayAgoIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ')
    const p1 = config.database?.default === 'mysql' ? '?' : '$1'

    try {
      await db.unsafe(`DELETE FROM hq_connect_codes WHERE expires_at < ${p1}`, [nowMs])
    }
    catch (error) {
      log.warn(`[scheduler] could not prune hq_connect_codes: ${error instanceof Error ? error.message : String(error)}`)
    }

    try {
      await db.unsafe(`DELETE FROM oauth_access_tokens WHERE revoked = 1 OR (expires_at IS NOT NULL AND expires_at < ${p1})`, [nowIso])
    }
    catch (error) {
      log.warn(`[scheduler] could not prune oauth_access_tokens: ${error instanceof Error ? error.message : String(error)}`)
    }

    try {
      await db.unsafe(`DELETE FROM password_reset_tokens WHERE created_at < ${p1}`, [dayAgoIso])
    }
    catch (error) {
      log.warn(`[scheduler] could not prune password_reset_tokens: ${error instanceof Error ? error.message : String(error)}`)
    }
  },
})
