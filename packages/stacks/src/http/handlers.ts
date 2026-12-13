import type { BlockQuery, Grain, RenderedBlock } from '../types'
import type { Registry } from '../semantic'
import type { Runner, StoredBlock } from '../runner'
import { csv, filename } from '../export'
import { pack } from '../layout'
import { GRAINS } from '../types'

export interface ReportSummary {
  id: number
  name: string
  slug: string
  description?: string
  status?: string
  timezone?: string
}

export interface LayoutItem {
  id: number
  x: number
  y: number
  w: number
  h: number
}

export interface ReportStore {
  list: () => Promise<ReportSummary[]>
  find: (slug: string) => Promise<Omit<ReportSummary, 'status'> | null>
  blocks: (reportId: number, published?: boolean) => Promise<StoredBlock[]>
  saveLayout?: (reportId: number, blocks: LayoutItem[]) => Promise<void>
  addBlock?: (reportId: number, kind: string) => Promise<StoredBlock>
  saveBlock?: (reportId: number, blockId: number, patch: Partial<StoredBlock>) => Promise<void>
  removeBlock?: (reportId: number, blockId: number) => Promise<void>
  publish?: (reportId: number) => Promise<void>
}

export interface Handlers {
  index: () => Promise<{ reports: ReportSummary[] }>
  show: (slug: string, published?: boolean) => Promise<{ report: Omit<ReportSummary, 'status'>, blocks: RenderedBlock[] }>
  schema: () => ReturnType<Registry['choices']>
  download: (slug: string, format: string) => Promise<{ body: string, headers: Record<string, string> }>
  saveLayout: (slug: string, blocks: LayoutItem[], movedId?: number) => Promise<{ blocks: RenderedBlock[], layout: LayoutItem[] }>
  addBlock: (slug: string, kind: string) => Promise<{ block: StoredBlock }>
  saveBlock: (slug: string, blockId: number, patch: Record<string, unknown>) => Promise<{ saved: true }>
  removeBlock: (slug: string, blockId: number) => Promise<{ removed: true }>
  publish: (slug: string) => Promise<{ published: true }>
  /** Whether this store can be written to at all, so a page can hide the builder. */
  editable: boolean
}

/** A write attempted against a store that does not accept writes. */
export class ReadOnly extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ReadOnly'
  }
}

export class NotFound extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NotFound'
  }
}

export class BadRequest extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BadRequest'
  }
}

/** The kinds a block may be. Checked rather than trusted, since it is posted. */
export const KINDS = ['big_number', 'line', 'area', 'bar', 'donut', 'table', 'funnel', 'heatmap', 'note'] as const as readonly string[]

export function createHandlers(
  store: ReportStore,
  runner: Runner,
  registry: Registry,
  timezone = 'UTC',
): Handlers {
  const locate = async (slug: string) => {
    const report = await store.find(slug)

    if (!report)
      throw new NotFound(`No report called '${slug}'.`)

    return report
  }

  const writable = Boolean(store.addBlock && store.saveBlock && store.removeBlock && store.publish && store.saveLayout)

  /** The block, if it belongs to this report. Both ids arrive from a browser. */
  const ownedBlock = async (slug: string, blockId: number) => {
    if (!Number.isInteger(blockId) || blockId <= 0)
      throw new NotFound(`No block ${blockId} on '${slug}'.`)

    const report = await locate(slug)
    const blocks = await store.blocks(report.id, false)

    if (!blocks.some(block => block.id === blockId))
      throw new NotFound(`No block ${blockId} on '${slug}'.`)

    return report
  }

  const mustWrite = () => {
    if (!writable)
      throw new ReadOnly('This report is defined in code and is not edited from the browser.')
  }

  return {
    editable: writable,

    async addBlock(slug, kind) {
      mustWrite()

      if (!KINDS.includes(kind))
        throw new NotFound(`'${kind}' is not a block kind.`)

      const report = await locate(slug)

      return { block: await store.addBlock!(report.id, kind) }
    },

    async saveBlock(slug, blockId, patch) {
      mustWrite()
      if (!patch || typeof patch !== 'object' || Array.isArray(patch))
        throw new BadRequest('A block update must be a JSON object.')

      const report = await ownedBlock(slug, blockId)

      const clean: Partial<StoredBlock> = {}

      if (typeof patch.title === 'string') clean.title = patch.title
      if (typeof patch.body === 'string') clean.body = patch.body
      if (patch.query && typeof patch.query === 'object' && !Array.isArray(patch.query))
        clean.query = readQuery(patch.query as Record<string, unknown>)

      await store.saveBlock!(report.id, blockId, clean)

      return { saved: true as const }
    },

    async removeBlock(slug, blockId) {
      mustWrite()
      const report = await ownedBlock(slug, blockId)
      await store.removeBlock!(report.id, blockId)

      return { removed: true as const }
    },

    async publish(slug) {
      mustWrite()
      const report = await locate(slug)
      await store.publish?.(report.id)

      return { published: true as const }
    },

    async index() {
      return { reports: await store.list() }
    },

    async show(slug, published = true) {
      const report = await locate(slug)
      const blocks = await store.blocks(report.id, published)

      return {
        report,
        blocks: await runner.report(blocks, report.timezone ?? timezone),
      }
    },

    schema() {
      return registry.choices()
    },

    async download(slug, format) {
      if (format !== 'csv')
        throw new NotFound(`Reports export as csv, not '${format}'.`)

      const report = await locate(slug)
      const blocks = await runner.report(await store.blocks(report.id, true), report.timezone ?? timezone)
      const body = csv(blocks)

      return {
        body,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename(report.name, 'csv')}"`,
        },
      }
    },

    async saveLayout(slug, incoming, movedId) {
      if (!store.saveLayout)
        throw new ReadOnly('This report is defined in code and is not edited from the browser.')

      if (!Array.isArray(incoming))
        throw new BadRequest('Layout payload must be an array of blocks.')

      const report = await locate(slug)
      const stored = await store.blocks(report.id, false)
      const byId = new Map<number, StoredBlock>()
      for (const block of stored) {
        if (typeof block.id === 'number')
          byId.set(block.id, block)
      }

      // Deduplicate (last entry wins) and accept only blocks owned by this report,
      // then merge any omitted owned blocks so partial payloads cannot create overlaps.
      const updates = new Map<number, LayoutItem>()

      for (const item of incoming) {
        if (!item || typeof item !== 'object')
          continue
        const id = Number((item as LayoutItem).id)
        if (!byId.has(id))
          continue
        const base = byId.get(id)!
        updates.set(id, {
          id,
          x: Number.isFinite(Number(item.x)) ? Number(item.x) : (base.x ?? 0),
          y: Number.isFinite(Number(item.y)) ? Number(item.y) : (base.y ?? 0),
          w: Number.isFinite(Number(item.w)) ? Number(item.w) : (base.w ?? 4),
          h: Number.isFinite(Number(item.h)) ? Number(item.h) : (base.h ?? 4),
        })
      }

      const merged: LayoutItem[] = [...updates.values()]

      for (const [id, base] of byId) {
        if (updates.has(id))
          continue
        merged.push({
          id,
          x: base.x ?? 0,
          y: base.y ?? 0,
          w: base.w ?? 4,
          h: base.h ?? 4,
        })
      }

      const pinned = typeof movedId === 'number' && Number.isInteger(movedId)
        ? (block: LayoutItem) => block.id === movedId
        : undefined
      const packed = pack(merged, pinned)
      const layout = packed.map(block => ({
        id: block.id,
        x: block.x,
        y: block.y,
        w: block.w,
        h: block.h,
      }))

      await store.saveLayout(report.id, layout)

      const rendered = await runner.report(await store.blocks(report.id, false), report.timezone ?? timezone)
      return { blocks: rendered, layout }
    },
  }
}

function readRef(value: unknown): { model?: string, key: string } | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return undefined
  const raw = value as Record<string, unknown>
  const key = typeof raw.key === 'string' ? raw.key.trim() : ''
  if (!key)
    return undefined
  const model = typeof raw.model === 'string' && raw.model.trim() ? raw.model.trim() : undefined
  return model ? { model, key } : { key }
}

/** The query a builder panel posts, validated and narrowed before it reaches storage. */
export function readQuery(input: Record<string, unknown>): BlockQuery {
  const rawGrain = typeof input.grain === 'string' && (GRAINS as readonly string[]).includes(input.grain)
    ? input.grain as Grain
    : undefined

  const rawLimit = input.limit !== undefined && input.limit !== null && input.limit !== ''
    ? Number(input.limit)
    : undefined
  const limit = rawLimit !== undefined && Number.isFinite(rawLimit) && rawLimit > 0
    ? Math.floor(rawLimit)
    : undefined

  let filters: BlockQuery['filters']
  if (Array.isArray(input.filters)) {
    const clean = input.filters
      .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object' && !Array.isArray(entry)))
      .map(entry => ({
        key: typeof entry.key === 'string' ? entry.key.trim() : '',
        op: typeof entry.op === 'string' ? entry.op.trim() : '',
        value: entry.value,
      }))
      .filter(entry => entry.key.length > 0 && entry.op.length > 0)
    filters = clean.length > 0 ? clean : undefined
  }

  return {
    model: input.model !== null && input.model !== undefined ? String(input.model) : '',
    measure: input.measure !== null && input.measure !== undefined ? String(input.measure) : '',
    dimension: readRef(input.dimension),
    time: readRef(input.time),
    grain: rawGrain,
    from: input.from ? String(input.from) : undefined,
    to: input.to ? String(input.to) : undefined,
    filters,
    limit,
  }
}
