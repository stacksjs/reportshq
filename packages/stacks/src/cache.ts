/**
 * Pluggable query-result caching for `Runner`.
 *
 * Keeps heavy dashboards off the primary database on repeated page loads while
 * preserving instant `fresh: true` cache-bypass and deterministic invalidation.
 */

export interface CachedEntry<T = unknown> {
  value: T
  cachedAt: string
  expiresAt: number
}

export interface CacheStore {
  get: <T = unknown>(key: string) => Promise<CachedEntry<T> | null>
  set: <T = unknown>(key: string, entry: CachedEntry<T>, ttlMs: number) => Promise<void>
  delete: (key: string) => Promise<void>
  clear: (prefix?: string) => Promise<void>
}

export interface MemoryCacheOptions {
  /** Maximum cached entries before oldest entries are evicted. Default 500. */
  maxEntries?: number
}

export class MemoryCacheStore implements CacheStore {
  private readonly entries = new Map<string, CachedEntry<unknown>>()
  private readonly maxEntries: number

  constructor(options: MemoryCacheOptions = {}) {
    const raw = options.maxEntries
    this.maxEntries = typeof raw === 'number' && Number.isFinite(raw) && raw > 0
      ? Math.floor(raw)
      : 500
  }

  async get<T = unknown>(key: string): Promise<CachedEntry<T> | null> {
    const found = this.entries.get(key)
    if (!found)
      return null
    if (found.expiresAt <= Date.now()) {
      this.entries.delete(key)
      return null
    }
    // Refresh recency order for LRU eviction.
    this.entries.delete(key)
    this.entries.set(key, found)
    return found as CachedEntry<T>
  }

  async set<T = unknown>(key: string, entry: CachedEntry<T>, _ttlMs: number): Promise<void> {
    if (this.entries.has(key))
      this.entries.delete(key)
    this.entries.set(key, entry)
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value
      if (oldest === undefined)
        break
      this.entries.delete(oldest)
    }
  }

  async delete(key: string): Promise<void> {
    this.entries.delete(key)
  }

  async clear(prefix?: string): Promise<void> {
    if (!prefix) {
      this.entries.clear()
      return
    }
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix))
        this.entries.delete(key)
    }
  }

  size(): number {
    return this.entries.size
  }
}

/** Deterministic canonical JSON stringification for cache key construction. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object')
    return JSON.stringify(value)
  if (Array.isArray(value))
    return `[${value.map(item => canonicalJson(item)).join(',')}]`
  const keys = Object.keys(value as Record<string, unknown>).sort()
  return `{${keys.map(k => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`).join(',')}}`
}
