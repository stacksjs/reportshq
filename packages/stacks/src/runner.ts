import type { BlockQuery, RenderedBlock, RunRange } from './types'
import type { Compiler } from './compiler'
import { SemanticError } from './semantic'

/** A block as stored: geometry, identity, and the question it asks. */
export interface StoredBlock {
  id?: number
  kind: RenderedBlock['kind']
  title?: string
  body?: string
  unit?: 'number' | 'currency'
  currency?: string
  invert?: boolean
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

/**
 * A report's blocks, run with bounded concurrency and isolated failures.
 */
export class Runner {
  private readonly concurrency: number
  private readonly timeoutMs?: number
  private readonly onError: (context: { id?: number, error: unknown }) => void

  constructor(private readonly compiler: Compiler, options: RunnerOptions = {}) {
    this.concurrency = resolveConcurrency(options.concurrency)
    this.timeoutMs = resolveTimeoutMs(options.timeoutMs)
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

  async report(blocks: StoredBlock[], timezone = 'UTC', range?: RunRange): Promise<RenderedBlock[]> {
    const results: RenderedBlock[] = new Array(blocks.length)
    let cursor = 0

    const worker = async () => {
      while (cursor < blocks.length) {
        const index = cursor++
        results[index] = await this.block(blocks[index]!, timezone, range)
      }
    }

    const workers = Math.min(this.concurrency, Math.max(1, blocks.length))
    await Promise.all(Array.from({ length: workers }, () => worker()))
    return results
  }

  async block(block: StoredBlock, timezone = 'UTC', range?: RunRange): Promise<RenderedBlock> {
    const frame: RenderedBlock = {
      id: block.id,
      kind: block.kind,
      title: block.title,
      body: block.body,
      ...(block.unit ? { unit: block.unit } : {}),
      ...(block.currency ? { currency: block.currency } : {}),
      ...(block.invert !== undefined ? { invert: block.invert } : {}),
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

    // Only apply a report-level date range to models that actually declare a time
    // column (so timeless summary tiles keep rendering), and replace both `from`
    // and `to` cleanly instead of mixing an open-ended override with a stale bound.
    const hasRangeOverride = Boolean(range && (range.from || range.to))
    const canApplyRange = hasRangeOverride && (
      typeof this.compiler.hasTimeColumn !== 'function'
      || this.compiler.hasTimeColumn(block.query.model)
    )

    let effectiveQuery: BlockQuery = block.query
    if (canApplyRange && range) {
      const { from: _oldFrom, to: _oldTo, ...rest } = block.query
      effectiveQuery = {
        ...rest,
        ...(range.from ? { from: range.from } : {}),
        ...(range.to ? { to: range.to } : {}),
      }
    }

    try {
      const runPromise = this.compiler.run(effectiveQuery, timezone)
      let result
      if (this.timeoutMs !== undefined) {
        // Attach a no-op rejection handler so an orphaned DB query that rejects
        // after timeout wins Promise.race never becomes an unhandled rejection.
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

      return {
        ...frame,
        ...result,
        ...(block.unit ? { unit: block.unit } : result.unit ? { unit: result.unit } : {}),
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
