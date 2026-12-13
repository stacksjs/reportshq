import type { BlockQuery, RenderedBlock } from './types'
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
  /** Max concurrent block queries per report. Defaults to 6. */
  concurrency?: number
  /** Optional hook for unexpected non-semantic failures. Defaults to `console.error`. */
  onError?: (context: { id?: number, error: unknown }) => void
}

function finiteInt(value: unknown, fallback: number, min: number): number {
  const num = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(num) ? Math.max(min, Math.floor(num)) : fallback
}

/**
 * A report's blocks, run with bounded concurrency and isolated failures.
 */
export class Runner {
  private readonly concurrency: number
  private readonly onError: (context: { id?: number, error: unknown }) => void

  constructor(private readonly compiler: Compiler, options: RunnerOptions = {}) {
    this.concurrency = Math.max(1, Math.floor(options.concurrency ?? 6))
    this.onError = options.onError ?? (({ id, error }) => console.error('[reportshq] block failed', { id, error }))
  }

  async report(blocks: StoredBlock[], timezone = 'UTC'): Promise<RenderedBlock[]> {
    const results: RenderedBlock[] = new Array(blocks.length)
    let cursor = 0

    const worker = async () => {
      while (cursor < blocks.length) {
        const index = cursor++
        results[index] = await this.block(blocks[index]!, timezone)
      }
    }

    const workers = Math.min(this.concurrency, Math.max(1, blocks.length))
    await Promise.all(Array.from({ length: workers }, () => worker()))
    return results
  }

  async block(block: StoredBlock, timezone = 'UTC'): Promise<RenderedBlock> {
    const frame: RenderedBlock = {
      id: block.id,
      kind: block.kind,
      title: block.title,
      body: block.body,
      ...(block.unit ? { unit: block.unit } : {}),
      ...(block.currency ? { currency: block.currency } : {}),
      ...(block.invert !== undefined ? { invert: block.invert } : {}),
      x: finiteInt(block.x, 0, 0),
      y: finiteInt(block.y, 0, 0),
      w: finiteInt(block.w, 4, 1),
      h: finiteInt(block.h, 4, 1),
      series: [],
      total: 0,
      error: null,
    }

    // A note has no query and is not a failure for lacking one.
    if (block.kind === 'note' || !block.query)
      return frame

    try {
      const result = await this.compiler.run(block.query, timezone)
      return { ...frame, ...result }
    }
    catch (error) {
      if (error instanceof SemanticError)
        return { ...frame, error: error.message }

      this.onError({ id: block.id, error })
      return { ...frame, error: 'This block could not be calculated.' }
    }
  }
}
