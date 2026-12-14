import {
  deleteExpiredTokens,
  deleteRevokedTokens,
  pruneExpiredAuthArtifacts,
  pruneOAuthAuthorizationArtifacts,
} from '@stacksjs/auth'
import { log } from '@stacksjs/logging'
import { Job } from '@stacksjs/queue'

/**
 * Prunes expired/revoked OAuth tokens and auxiliary auth state (password resets,
 * 2FA challenges/pending secrets, remember tokens, email verifications, magic
 * links, impersonations, and HQ connect codes) via `@stacksjs/auth` primitives.
 */
export default new Job({
  name: 'PruneExpiredAuthState',
  description: 'Remove expired connect codes, access/refresh tokens, password resets, and auth challenges',
  handle: async () => {
    try {
      await deleteExpiredTokens()
      await deleteRevokedTokens()
    }
    catch (error) {
      log.warn(`[scheduler] could not prune oauth tokens: ${error instanceof Error ? error.message : String(error)}`)
    }

    try {
      await pruneOAuthAuthorizationArtifacts()
    }
    catch (error) {
      log.warn(`[scheduler] could not prune oauth authorization artifacts: ${error instanceof Error ? error.message : String(error)}`)
    }

    try {
      await pruneExpiredAuthArtifacts()
    }
    catch (error) {
      log.warn(`[scheduler] could not prune auth artifacts: ${error instanceof Error ? error.message : String(error)}`)
    }
  },
})
