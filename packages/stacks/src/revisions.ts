import type { StoredBlock } from './runner'
import { canonicalJson } from './cache'

export interface RevisionRecord {
  id: number
  reportId: number
  version: number
  author?: string | null
  note?: string | null
  blocks: StoredBlock[]
  createdAt: string
}

export interface RevisionDiff {
  added: StoredBlock[]
  removed: StoredBlock[]
  changed: Array<{ before: StoredBlock, after: StoredBlock }>
}

export interface RevisionStore {
  create: (record: Omit<RevisionRecord, 'id'>) => Promise<RevisionRecord>
  list: (reportId: number) => Promise<RevisionRecord[]>
  find: (reportId: number, revisionId: number) => Promise<RevisionRecord | null>
}

export class MemoryRevisionStore implements RevisionStore {
  private readonly records: RevisionRecord[] = []
  private nextId = 1

  async create(record: Omit<RevisionRecord, 'id'>): Promise<RevisionRecord> {
    const saved: RevisionRecord = {
      id: this.nextId++,
      ...record,
      blocks: structuredClone(record.blocks),
    }
    this.records.push(saved)
    return structuredClone(saved)
  }

  async list(reportId: number): Promise<RevisionRecord[]> {
    return this.records
      .filter(r => r.reportId === reportId)
      .sort((a, b) => b.version - a.version)
      .map(r => structuredClone(r))
  }

  async find(reportId: number, revisionId: number): Promise<RevisionRecord | null> {
    const found = this.records.find(r => r.reportId === reportId && r.id === revisionId)
    return found ? structuredClone(found) : null
  }
}

export function diffRevisions(before: StoredBlock[], after: StoredBlock[]): RevisionDiff {
  const beforeMap = new Map<string, StoredBlock>()
  const afterMap = new Map<string, StoredBlock>()

  before.forEach((b, idx) => beforeMap.set(b.id !== undefined ? `id:${b.id}` : `idx:${idx}`, b))
  after.forEach((b, idx) => afterMap.set(b.id !== undefined ? `id:${b.id}` : `idx:${idx}`, b))

  const added: StoredBlock[] = []
  const removed: StoredBlock[] = []
  const changed: Array<{ before: StoredBlock, after: StoredBlock }> = []

  for (const [key, block] of afterMap) {
    const prev = beforeMap.get(key)
    if (!prev)
      added.push(block)
    else if (canonicalJson(prev) !== canonicalJson(block))
      changed.push({ before: prev, after: block })
  }

  for (const [key, block] of beforeMap) {
    if (!afterMap.has(key))
      removed.push(block)
  }

  return { added, removed, changed }
}

/**
 * Versioned revision snapshots, diffs, and rollback for database-backed reports.
 */
export class RevisionService {
  constructor(
    private readonly store: RevisionStore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async snapshot(
    reportId: number,
    blocks: StoredBlock[],
    meta: { author?: string | null, note?: string | null } = {},
  ): Promise<RevisionRecord> {
    const existing = await this.store.list(reportId)
    const nextVersion = existing.length > 0 ? existing[0]!.version + 1 : 1
    return this.store.create({
      reportId,
      version: nextVersion,
      author: meta.author ?? null,
      note: meta.note ?? null,
      blocks: structuredClone(blocks),
      createdAt: this.now().toISOString(),
    })
  }

  async history(reportId: number): Promise<RevisionRecord[]> {
    return this.store.list(reportId)
  }

  async find(reportId: number, revisionId: number): Promise<RevisionRecord | null> {
    return this.store.find(reportId, revisionId)
  }

  async diff(reportId: number, fromRevisionId: number, toRevisionId: number): Promise<RevisionDiff | null> {
    const [from, to] = await Promise.all([
      this.store.find(reportId, fromRevisionId),
      this.store.find(reportId, toRevisionId),
    ])
    if (!from || !to)
      return null
    return diffRevisions(from.blocks, to.blocks)
  }
}
