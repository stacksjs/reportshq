import type { CacheStore } from './cache'
import type { Compiler } from './compiler'
import type {
  BlockQuery,
  DrillThroughOptions,
  DrillThroughResult,
  GoalConfig,
  MeasureUnit,
  QueryResult,
  RenderedBlock,
  RunOptions,
  RunRange,
  TableThreshold,
} from './types'
import { canonicalJson } from './cache'
import { resolveDatePreset } from './presets'
import { SemanticError } from './semantic'

/** A block as stored: geometry, identity, and the question it asks. */
export interface StoredBlock {
  id?: number
  kind: RenderedBlock['kind']
  title?: string
  body?: string
  unit?: MeasureUnit
  currency?: string
  invert?: boolean
  goal?: GoalConfig
  tab?: string
  mode?: 'default' | 'cohort'
  thresholds?: TableThreshold[]
  x?: number
  y?: number
  w?: number
  h?: number
  query?: BlockQuery
}

export interface RunnerOptions {
  /** Max concurrent block queries per report. Defaults to 6 (clamped 1..64). */
  concurrency?: number
  /** Optional per-block timeout in milliseconds (clamped 100..300000). */
  timeoutMs?: number
  /** Optional pluggable query cache store. */
  cache?: CacheStore
  /** Cache entry lifetime in milliseconds when `cache` is set. Defaults to 60000ms. */
  cacheTtlMs?: number
  /** Optional hook for unexpected non-semantic failures. Defaults to `console.error`. */
  onError?: (context: { id?: number, error: unknown }) => void
}

const MAX_COORD_X = 11
const MAX_COORD_Y = 500
const MAX_SPAN_W = 12
const MAX_SPAN_H = 12

function finiteInt(value: unknown, fallback: number, min: number, max: number): number {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean')
    return fallback
  const num = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(num) ? Math.min(max, Math.max(min, Math.floor(num))) : fallback
}

function resolveConcurrency(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value))
    return 6
  return Math.max(1, Math.min(64, Math.floor(value)))
}

function resolveTimeoutMs(value: number | undefined): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
    return undefined
  return Math.max(100, Math.min(300_000, Math.floor(value)))
}

function resolveCacheTtlMs(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
    return 60_000
  return Math.max(1000, Math.min(86_400_000, Math.floor(value)))
}

function effectiveRange(range: RunRange | undefined, timezone: string): { from?: string, to?: string } | undefined {
  if (!range)
    return undefined
  if (range.from || range.to)
    return { from: range.from, to: range.to }
  if (range.preset)
    return resolveDatePreset(range.preset, timezone)
  return undefined
}

/**
 * A report's blocks, run with bounded concurrency, optional caching, tenant
 * scoping, report-level filters, and isolated failures.
 */
export class Runner {
  private readonly concurrency: number
  private readonly timeoutMs?: number
  private readonly cache?: CacheStore
  private readonly cacheTtlMs: number
  private readonly onError: (context: { id?: number, error: unknown }) => void

  constructor(private readonly compiler: Compiler, options: RunnerOptions = {}) {
    this.concurrency = resolveConcurrency(options.concurrency)
    this.timeoutMs = resolveTimeoutMs(options.timeoutMs)
    this.cache = options.cache
    this.cacheTtlMs = resolveCacheTtlMs(options.cacheTtlMs)
    this.onError = options.onError ?? (({ id, error }) => console.error('[reportshq] block failed', { id, error }))
  }

  private safeOnError(context: { id?: number, error: unknown }): void {
    try {
      this.onError(context)
    }
    catch {
      // Never allow an error observer hook to crash report rendering.
    }
  }

  async report(
    blocks: StoredBlock[],
    timezone = 'UTC',
    range?: RunRange,
    options: RunOptions = {},
  ): Promise<RenderedBlock[]> {
    const results: RenderedBlock[] = new Array(blocks.length)
    let cursor = 0

    const worker = async () => {
      while (cursor < blocks.length) {
        const index = cursor++
        results[index] = await this.block(blocks[index]!, timezone, range, options)
      }
    }

    const workers = Math.min(this.concurrency, Math.max(1, blocks.length))
    await Promise.all(Array.from({ length: workers }, () => worker()))
    return results
  }

  async drillThrough(
    block: StoredBlock,
    range?: RunRange,
    options: DrillThroughOptions = {},
  ): Promise<DrillThroughResult> {
    if (block.kind === 'note' || !block.query)
      throw new SemanticError('This block has no query to drill into.')

    const timezone = options.timezone ?? 'UTC'
    const effectiveQuery = this.applyRangeToQuery(block.query, range, timezone)
    return this.compiler.drillThrough(effectiveQuery, options)
  }

  private applyRangeToQuery(query: BlockQuery, range: RunRange | undefined, timezone: string): BlockQuery {
    const resolved = effectiveRange(range, timezone)
    const hasRangeOverride = Boolean(resolved && (resolved.from || resolved.to))
    const canApplyRange = hasRangeOverride && (
      typeof this.compiler.hasTimeColumn !== 'function'
      || this.compiler.hasTimeColumn(query.model)
    )

    if (!canApplyRange || !resolved)
      return query

    const { from: _oldFrom, to: _oldTo, preset: _oldPreset, ...rest } = query
    return {
      ...rest,
      ...(resolved.from ? { from: resolved.from } : {}),
      ...(resolved.to ? { to: resolved.to } : {}),
    }
  }

  async block(
    block: StoredBlock,
    timezone = 'UTC',
    range?: RunRange,
    options: RunOptions = {},
  ): Promise<RenderedBlock> {
    const frame: RenderedBlock = {
      id: block.id,
      kind: block.kind,
      title: block.title,
      body: block.body,
      ...(block.unit ? { unit: block.unit } : {}),
      ...(block.currency ? { currency: block.currency } : {}),
      ...(block.invert !== undefined ? { invert: block.invert } : {}),
      ...(block.goal ? { goal: block.goal } : {}),
      ...(block.tab ? { tab: block.tab } : {}),
      ...(block.mode ? { mode: block.mode } : {}),
      ...(block.thresholds ? { thresholds: block.thresholds } : {}),
      x: finiteInt(block.x, 0, 0, MAX_COORD_X),
      y: finiteInt(block.y, 0, 0, MAX_COORD_Y),
      w: finiteInt(block.w, 4, 1, MAX_SPAN_W),
      h: finiteInt(block.h, 4, 1, MAX_SPAN_H),
      series: [],
      total: 0,
      error: null,
    }

    // A note has no query and is not a failure for lacking one.
    if (block.kind === 'note' || !block.query)
      return frame

    const effectiveQuery = this.applyRangeToQuery(block.query, range, timezone)
    const queryMeta: RenderedBlock['queryMeta'] = {
      model: effectiveQuery.model,
      measure: effectiveQuery.measure,
      ...(effectiveQuery.dimension ? { dimensionKey: effectiveQuery.dimension.key } : {}),
      ...(effectiveQuery.time ? { timeKey: effectiveQuery.time.key } : {}),
      drillable: true,
    }

    // Only cache when there is no opaque viewer object (or viewer is primitive/plain serializable).
    const canCache = Boolean(this.cache) && options.viewer === undefined
    const cacheKey = canCache
      ? `rhq:block:${canonicalJson({ q: effectiveQuery, tz: timezone, scope: options.scope ?? null, filters: options.reportFilters ?? null })}`
      : ''

    if (canCache && !options.fresh && this.cache) {
      const hit = await this.cache.get<QueryResult>(cacheKey)
      if (hit) {
        return {
          ...frame,
          ...hit.value,
          ...(block.unit ? { unit: block.unit } : hit.value.unit ? { unit: hit.value.unit } : {}),
          cachedAt: hit.cachedAt,
          queryMeta,
        }
      }
    }

    try {
      const runPromise = this.compiler.run(effectiveQuery, timezone, options)
      let result: QueryResult
      if (this.timeoutMs !== undefined) {
        runPromise.catch(() => {})
        let timer: ReturnType<typeof setTimeout> | undefined
        try {
          result = await Promise.race([
            runPromise,
            new Promise<never>((_resolve, reject) => {
              timer = setTimeout(() => reject(new Error(`Block query timed out after ${this.timeoutMs}ms.`)), this.timeoutMs)
            }),
          ])
        }
        finally {
          if (timer !== undefined)
            clearTimeout(timer)
        }
      }
      else {
        result = await runPromise
      }

      const computedAt = new Date().toISOString()
      if (canCache && this.cache) {
        await this.cache.set(
          cacheKey,
          { value: result, cachedAt: computedAt, expiresAt: Date.now() + this.cacheTtlMs },
          this.cacheTtlMs,
        )
      }

      return {
        ...frame,
        ...result,
        ...(block.unit ? { unit: block.unit } : result.unit ? { unit: result.unit } : {}),
        cachedAt: canCache ? computedAt : null,
        queryMeta,
      }
    }
    catch (error) {
      if (error instanceof SemanticError)
        return { ...frame, error: error.message }

      this.safeOnError({ id: block.id, error })
      return { ...frame, error: 'This block could not be calculated.' }
    }
  }
}
