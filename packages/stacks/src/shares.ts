import type { RunRange, ScopeMap } from './types'
import { createHash, randomBytes } from 'node:crypto'

export const SHARE_TOKEN_PREFIX = 'rhq_shr_'

export interface ShareRecord {
  id: number
  reportId: number
  reportSlug: string
  /** SHA-256 hex digest of the raw share token. The raw token is never stored. */
  tokenHash: string
  label?: string
  /** Optional locked tenant scope enforced on every view of this share link. */
  scope?: ScopeMap
  /** Optional locked dashboard filter values. */
  filters?: ScopeMap
  /** Optional locked date range or preset. */
  range?: RunRange
  expiresAt?: string | null
  revokedAt?: string | null
  createdAt: string
}

export interface CreateShareInput {
  reportId: number
  reportSlug: string
  label?: string
  scope?: ScopeMap
  filters?: ScopeMap
  range?: RunRange
  /** Lifetime in seconds from creation, or `null` for non-expiring. */
  expiresInSeconds?: number | null
}

export interface CreatedShare {
  share: ShareRecord
  /** Raw secret token, shown once on creation. */
  token: string
}

export interface ShareStore {
  create: (record: Omit<ShareRecord, 'id'>) => Promise<ShareRecord>
  findByTokenHash: (tokenHash: string) => Promise<ShareRecord | null>
  listForReport: (reportId: number) => Promise<ShareRecord[]>
  revoke: (id: number, revokedAt: string) => Promise<boolean>
}

export function hashShareToken(rawToken: string): string {
  return createHash('sha256').update(rawToken, 'utf8').digest('hex')
}

export class MemoryShareStore implements ShareStore {
  private readonly records: ShareRecord[] = []
  private nextId = 1

  async create(record: Omit<ShareRecord, 'id'>): Promise<ShareRecord> {
    const saved: ShareRecord = { id: this.nextId++, ...record }
    this.records.push(saved)
    return { ...saved }
  }

  async findByTokenHash(tokenHash: string): Promise<ShareRecord | null> {
    const found = this.records.find(r => r.tokenHash === tokenHash)
    return found ? { ...found } : null
  }

  async listForReport(reportId: number): Promise<ShareRecord[]> {
    return this.records.filter(r => r.reportId === reportId).map(r => ({ ...r }))
  }

  async revoke(id: number, revokedAt: string): Promise<boolean> {
    const found = this.records.find(r => r.id === id)
    if (!found)
      return false
    found.revokedAt = revokedAt
    return true
  }
}

/**
 * Revocable, expiring, optionally tenant-scoped share links.
 *
 * Parity with `reportshq/laravel`'s `Share` model, plus locked `scope`,
 * `filters`, and `range` for customer-facing embeds with zero external server.
 */
export class ShareService {
  constructor(
    private readonly store: ShareStore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async create(input: CreateShareInput): Promise<CreatedShare> {
    const token = `${SHARE_TOKEN_PREFIX}${randomBytes(24).toString('hex')}`
    const tokenHash = hashShareToken(token)
    const createdDate = this.now()
    const expiresAt = typeof input.expiresInSeconds === 'number' && Number.isFinite(input.expiresInSeconds) && input.expiresInSeconds > 0
      ? new Date(createdDate.getTime() + Math.floor(input.expiresInSeconds) * 1000).toISOString()
      : null

    const share = await this.store.create({
      reportId: input.reportId,
      reportSlug: input.reportSlug,
      tokenHash,
      ...(input.label ? { label: input.label.trim().slice(0, 120) } : {}),
      ...(input.scope ? { scope: input.scope } : {}),
      ...(input.filters ? { filters: input.filters } : {}),
      ...(input.range ? { range: input.range } : {}),
      expiresAt,
      revokedAt: null,
      createdAt: createdDate.toISOString(),
    })

    return { share, token }
  }

  async resolve(rawToken: string): Promise<ShareRecord | null> {
    const trimmed = typeof rawToken === 'string' ? rawToken.trim() : ''
    if (!trimmed.startsWith(SHARE_TOKEN_PREFIX) || trimmed.length < SHARE_TOKEN_PREFIX.length + 16)
      return null

    const found = await this.store.findByTokenHash(hashShareToken(trimmed))
    if (!found || found.revokedAt)
      return null

    if (found.expiresAt) {
      const exp = Date.parse(found.expiresAt)
      if (!Number.isNaN(exp) && exp <= this.now().getTime())
        return null
    }

    return found
  }

  async list(reportId: number): Promise<ShareRecord[]> {
    return this.store.listForReport(reportId)
  }

  async revoke(id: number): Promise<boolean> {
    return this.store.revoke(id, this.now().toISOString())
  }
}
