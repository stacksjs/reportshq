import type { BlockQuery, Grain, RenderedBlock, RunRange } from '../types'
import type { Registry } from '../semantic'
import type { Runner, StoredBlock } from '../runner'
import { csv, filename, xlsx } from '../export'
import { pack } from '../layout'
import { GRAINS } from '../types'

const MAX_TITLE_LENGTH = 200
const MAX_BODY_LENGTH = 10_000
const MAX_FILTERS = 50
const MAX_IN_VALUES = 500
const MAX_FILTER_STRING_LENGTH = 500
const MAX_LAYOUT_ITEMS = 1000
const MAX_COORD_X = 11
const MAX_COORD_Y = 500
const MAX_SPAN_W = 12
const MAX_SPAN_H = 12
const CURRENCY_RE = /^[A-Z]{3}$/
const utf8Encoder = new TextEncoder()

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

export interface DownloadResponse {
  body: string | Uint8Array
  headers: Record<string, string>
}

export interface Handlers {
  index: () => Promise<{ reports: ReportSummary[] }>
  show: (slug: string, published?: boolean, range?: RunRange) => Promise<{ report: Omit<ReportSummary, 'status'>, blocks: RenderedBlock[] }>
  schema: () => ReturnType<Registry['choices']>
  download: (slug: string, format: string, range?: RunRange, published?: boolean) => Promise<DownloadResponse>
  saveLayout: (slug: string, blocks: LayoutItem[], movedId?: number) => Promise<{ layout: LayoutItem[] }>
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

function strictFiniteInt(value: unknown, fallback: number, min: number, max: number): number {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean')
    return fallback
  const num = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(num))
    return fallback
  return Math.min(max, Math.max(min, Math.floor(num)))
}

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
    if (!Number.isSafeInteger(blockId) || blockId <= 0)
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

      if (typeof kind !== 'string' || !KINDS.includes(kind))
        throw new BadRequest(`'${String(kind)}' is not a block kind.`)

      const report = await locate(slug)

      return { block: await store.addBlock!(report.id, kind) }
    },

    async saveBlock(slug, blockId, patch) {
      mustWrite()
      if (!patch || typeof patch !== 'object' || Array.isArray(patch))
        throw new BadRequest('A block update must be a JSON object.')

      const report = await ownedBlock(slug, blockId)

      const clean: Partial<StoredBlock> = {}

      if ('title' in patch && patch.title !== undefined) {
        if (typeof patch.title !== 'string')
          throw new BadRequest('Block title must be a string.')
        if (patch.title.length > MAX_TITLE_LENGTH)
          throw new BadRequest(`Block title may be at most ${MAX_TITLE_LENGTH} characters.`)
        clean.title = patch.title
      }

      if ('body' in patch && patch.body !== undefined) {
        if (typeof patch.body !== 'string')
          throw new BadRequest('Block body must be a string.')
        if (patch.body.length > MAX_BODY_LENGTH)
          throw new BadRequest(`Block body may be at most ${MAX_BODY_LENGTH} characters.`)
        clean.body = patch.body
      }

      if ('unit' in patch && patch.unit !== undefined) {
        if (patch.unit !== 'number' && patch.unit !== 'currency')
          throw new BadRequest("Block unit must be 'number' or 'currency'.")
        clean.unit = patch.unit
      }

      if ('currency' in patch && patch.currency !== undefined) {
        if (typeof patch.currency !== 'string')
          throw new BadRequest('Block currency must be a 3-letter ISO currency code.')
        const code = patch.currency.trim().toUpperCase()
        if (!CURRENCY_RE.test(code))
          throw new BadRequest('Block currency must be a 3-letter ISO currency code (e.g. USD).')
        clean.currency = code
      }

      if ('invert' in patch && patch.invert !== undefined) {
        if (typeof patch.invert !== 'boolean')
          throw new BadRequest('Block invert flag must be a boolean.')
        clean.invert = patch.invert
      }

      if ('query' in patch && patch.query !== undefined) {
        if (patch.query === null) {
          // Note blocks carry no query; allow callers to omit or send null cleanly.
          clean.query = undefined
        }
        else {
          if (typeof patch.query !== 'object' || Array.isArray(patch.query))
            throw new BadRequest('Block query must be an object.')
          clean.query = readQuery(patch.query as Record<string, unknown>)
        }
      }

      if (Object.keys(clean).length === 0)
        throw new BadRequest('Block update did not include any editable fields.')

      await store.saveBlock!(report.id, blockId, clean)

      return { saved: true as const }
    },

    async removeBlock(slug, blockId) {
      mustWrite()
      const report = await ownedBlock(slug, blockId)
      await store.removeBlock!(report.id, blockId)

      // Compact remaining blocks after deletion so removing a tile closes its gap.
      if (store.saveLayout) {
        const remaining = (await store.blocks(report.id, false))
          .filter((block): block is StoredBlock & { id: number } => typeof block.id === 'number' && block.id !== blockId)
          .map(block => ({
            id: block.id,
            x: strictFiniteInt(block.x, 0, 0, MAX_COORD_X),
            y: strictFiniteInt(block.y, 0, 0, MAX_COORD_Y),
            w: strictFiniteInt(block.w, 4, 1, MAX_SPAN_W),
            h: strictFiniteInt(block.h, 4, 1, MAX_SPAN_H),
          }))
        if (remaining.length > 0) {
          const compacted = pack(remaining).map(b => ({ id: b.id, x: b.x, y: b.y, w: b.w, h: b.h }))
          await store.saveLayout(report.id, compacted)
        }
      }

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

    async show(slug, published = true, range) {
      const report = await locate(slug)
      const blocks = await store.blocks(report.id, published)

      return {
        report,
        blocks: await runner.report(blocks, report.timezone ?? timezone, range),
      }
    },

    schema() {
      return registry.choices()
    },

    async download(slug, format, range, published = true) {
      const normalizedFormat = typeof format === 'string' ? format.trim().toLowerCase() : ''
      if (normalizedFormat !== 'csv' && normalizedFormat !== 'xlsx')
        throw new NotFound(`Reports export as csv or xlsx, not '${format}'.`)

      const report = await locate(slug)
      const blocks = await runner.report(await store.blocks(report.id, published), report.timezone ?? timezone, range)

      if (normalizedFormat === 'xlsx') {
        const body = xlsx(blocks, report.name)
        return {
          body,
          headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': `attachment; filename="${filename(report.name, 'xlsx')}"`,
            'Content-Length': String(body.byteLength),
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        }
      }

      const body = csv(blocks)
      return {
        body,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename(report.name, 'csv')}"`,
          'Content-Length': String(utf8Encoder.encode(body).byteLength),
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      }
    },

    /**
     * Save block positions. Intentionally permitted when a store supplies only
     * `saveLayout` (partial-write contract), and returns only the packed layout
     * without re-running every block's SQL query.
     */
    async saveLayout(slug, incoming, movedId) {
      if (!store.saveLayout)
        throw new ReadOnly('This report is defined in code and is not edited from the browser.')

      if (!Array.isArray(incoming))
        throw new BadRequest('Layout payload must be an array of blocks.')

      if (incoming.length > MAX_LAYOUT_ITEMS)
        throw new BadRequest(`Layout payload may contain at most ${MAX_LAYOUT_ITEMS} items.`)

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
        const rawId = (item as LayoutItem).id
        if (typeof rawId === 'boolean' || rawId === null || rawId === undefined || (rawId as unknown) === '')
          continue
        const id = Number(rawId)
        if (!Number.isSafeInteger(id) || !byId.has(id))
          continue
        const base = byId.get(id)!
        updates.set(id, {
          id,
          x: strictFiniteInt(item.x, strictFiniteInt(base.x, 0, 0, MAX_COORD_X), 0, MAX_COORD_X),
          y: strictFiniteInt(item.y, strictFiniteInt(base.y, 0, 0, MAX_COORD_Y), 0, MAX_COORD_Y),
          w: strictFiniteInt(item.w, strictFiniteInt(base.w, 4, 1, MAX_SPAN_W), 1, MAX_SPAN_W),
          h: strictFiniteInt(item.h, strictFiniteInt(base.h, 4, 1, MAX_SPAN_H), 1, MAX_SPAN_H),
        })
      }

      const merged: LayoutItem[] = [...updates.values()]

      for (const [id, base] of byId) {
        if (updates.has(id))
          continue
        merged.push({
          id,
          x: strictFiniteInt(base.x, 0, 0, MAX_COORD_X),
          y: strictFiniteInt(base.y, 0, 0, MAX_COORD_Y),
          w: strictFiniteInt(base.w, 4, 1, MAX_SPAN_W),
          h: strictFiniteInt(base.h, 4, 1, MAX_SPAN_H),
        })
      }

      const pinned = typeof movedId === 'number' && Number.isSafeInteger(movedId)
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

      return { layout }
    },
  }
}

function readDimensionRef(value: unknown): { model?: string, key: string, relation?: string } | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return undefined
  const raw = value as Record<string, unknown>
  const key = typeof raw.key === 'string' ? raw.key.trim() : ''
  if (!key)
    return undefined
  const model = typeof raw.model === 'string' && raw.model.trim() ? raw.model.trim() : undefined
  const relation = typeof raw.relation === 'string' && raw.relation.trim() ? raw.relation.trim() : undefined
  return {
    ...(model ? { model } : {}),
    key,
    ...(relation ? { relation } : {}),
  }
}

function readTimeRef(value: unknown): { model?: string, key: string } | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return undefined
  const raw = value as Record<string, unknown>
  const key = typeof raw.key === 'string' ? raw.key.trim() : ''
  if (!key)
    return undefined
  const model = typeof raw.model === 'string' && raw.model.trim() ? raw.model.trim() : undefined
  return model ? { model, key } : { key }
}

function clampString(value: string): string {
  return value.length > MAX_FILTER_STRING_LENGTH ? value.slice(0, MAX_FILTER_STRING_LENGTH) : value
}

function readScalarFilterValue(value: unknown): unknown {
  if (value === null || value === undefined)
    return null
  if (typeof value === 'string')
    return clampString(value)
  if (typeof value === 'boolean')
    return value
  if (typeof value === 'number' && Number.isFinite(value))
    return value
  if (Array.isArray(value)) {
    return value
      .slice(0, MAX_IN_VALUES)
      .filter(
        item => typeof item === 'string' || typeof item === 'boolean' || (typeof item === 'number' && Number.isFinite(item)),
      )
      .map(item => (typeof item === 'string' ? clampString(item) : item))
  }
  return undefined
}

function readStringField(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function readOptionalDateString(value: unknown): string | undefined {
  if (typeof value !== 'string')
    return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

/** The query a builder panel posts, validated and narrowed before it reaches storage. */
export function readQuery(input: Record<string, unknown>): BlockQuery {
  const rawGrain = typeof input.grain === 'string' && (GRAINS as readonly string[]).includes(input.grain)
    ? input.grain as Grain
    : undefined

  const rawLimit = input.limit !== undefined && input.limit !== null && input.limit !== '' && typeof input.limit !== 'boolean'
    ? Number(input.limit)
    : undefined
  const limit = rawLimit !== undefined && Number.isFinite(rawLimit) && rawLimit > 0
    ? Math.floor(rawLimit)
    : undefined

  let filters: BlockQuery['filters']
  if (Array.isArray(input.filters)) {
    const clean = input.filters
      .slice(0, MAX_FILTERS)
      .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object' && !Array.isArray(entry)))
      .map((entry) => {
        const model = typeof entry.model === 'string' && entry.model.trim() ? entry.model.trim() : undefined
        const relation = typeof entry.relation === 'string' && entry.relation.trim() ? entry.relation.trim() : undefined
        return {
          ...(model ? { model } : {}),
          ...(relation ? { relation } : {}),
          key: typeof entry.key === 'string' ? entry.key.trim() : '',
          op: typeof entry.op === 'string' ? entry.op.trim() : '',
          value: readScalarFilterValue(entry.value),
        }
      })
      .filter(entry => entry.key.length > 0 && entry.op.length > 0 && entry.value !== undefined)
    filters = clean.length > 0 ? clean : undefined
  }

  return {
    model: readStringField(input.model),
    measure: readStringField(input.measure),
    dimension: readDimensionRef(input.dimension),
    time: readTimeRef(input.time),
    grain: rawGrain,
    from: readOptionalDateString(input.from),
    to: readOptionalDateString(input.to),
    filters,
    limit,
    ...(typeof input.compare === 'boolean' ? { compare: input.compare } : {}),
  }
}
