import type { RevisionRecord, RevisionService } from '../revisions'
import type { Runner, StoredBlock } from '../runner'
import type { Registry } from '../semantic'
import type { CreatedShare, ShareRecord, ShareService } from '../shares'
import type {
  BlockQuery,
  CompareMode,
  DatePreset,
  DrillThroughOptions,
  DrillThroughResult,
  GoalConfig,
  Grain,
  RenderedBlock,
  ReportFilterDefinition,
  RunOptions,
  RunRange,
  ScopeMap,
  SortOrder,
  TableThreshold,
} from '../types'
import { csv, filename, xlsx } from '../export'
import { pack } from '../layout'
import { DATE_PRESETS, GRAINS } from '../types'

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
const SORT_ORDERS = new Set<string>(['value_desc', 'value_asc', 'label_asc', 'label_desc'])
const THRESHOLD_OPS = new Set<string>(['>', '>=', '<', '<=', '='])
const THRESHOLD_TONES = new Set<string>(['good', 'warn', 'bad'])
const utf8Encoder = new TextEncoder()

export interface ReportSummary {
  id: number
  name: string
  slug: string
  description?: string
  status?: string
  timezone?: string
  filters?: ReportFilterDefinition[]
  tabs?: string[]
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
  restoreBlocks?: (reportId: number, blocks: StoredBlock[]) => Promise<void>
}

export interface HandlerServices {
  shares?: ShareService
  revisions?: RevisionService
}

export interface DownloadResponse {
  body: string | Uint8Array
  headers: Record<string, string>
}

export interface Handlers {
  index: () => Promise<{ reports: ReportSummary[] }>
  show: (slug: string, published?: boolean, range?: RunRange, options?: RunOptions) => Promise<{ report: Omit<ReportSummary, 'status'>, blocks: RenderedBlock[] }>
  schema: () => ReturnType<Registry['choices']>
  download: (slug: string, format: string, range?: RunRange, published?: boolean, options?: RunOptions) => Promise<DownloadResponse>
  drillThrough: (slug: string, blockId: number, range?: RunRange, options?: DrillThroughOptions) => Promise<DrillThroughResult>
  saveLayout: (slug: string, blocks: LayoutItem[], movedId?: number) => Promise<{ layout: LayoutItem[] }>
  addBlock: (slug: string, kind: string) => Promise<{ block: StoredBlock }>
  saveBlock: (slug: string, blockId: number, patch: Record<string, unknown>) => Promise<{ saved: true }>
  removeBlock: (slug: string, blockId: number) => Promise<{ removed: true }>
  publish: (slug: string) => Promise<{ published: true, revision?: RevisionRecord }>
  createShare: (slug: string, input?: { label?: string, scope?: ScopeMap, filters?: ScopeMap, range?: RunRange, expiresInSeconds?: number | null }) => Promise<CreatedShare>
  listShares: (slug: string) => Promise<{ shares: ShareRecord[] }>
  revokeShare: (shareId: number) => Promise<{ revoked: true }>
  showShared: (token: string, range?: RunRange, options?: RunOptions) => Promise<{ report: Omit<ReportSummary, 'status'>, blocks: RenderedBlock[], share: Pick<ShareRecord, 'id' | 'label' | 'expiresAt'> }>
  revisions: (slug: string) => Promise<{ revisions: RevisionRecord[] }>
  restoreRevision: (slug: string, revisionId: number) => Promise<{ restored: true, revision: RevisionRecord }>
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
export const KINDS = [
  'big_number',
  'line',
  'area',
  'area_stacked',
  'bar',
  'bar_stacked',
  'bar_stacked_100',
  'donut',
  'table',
  'pivot',
  'combo',
  'funnel',
  'heatmap',
  'note',
] as const as readonly string[]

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
  services: HandlerServices = {},
): Handlers {
  const locate = async (slug: string) => {
    const report = await store.find(slug)

    if (!report)
      throw new NotFound(`No report called '${slug}'.`)

    return report
  }

  const writable = Boolean(store.addBlock && store.saveBlock && store.removeBlock && store.publish && store.saveLayout)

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
        if (patch.unit !== 'number' && patch.unit !== 'currency' && patch.unit !== 'percent')
          throw new BadRequest("Block unit must be 'number', 'currency', or 'percent'.")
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

      if ('tab' in patch && patch.tab !== undefined) {
        if (patch.tab === null || patch.tab === '') {
          clean.tab = undefined
        }
        else if (typeof patch.tab === 'string') {
          clean.tab = patch.tab.trim().slice(0, 80) || undefined
        }
        else {
          throw new BadRequest('Block tab must be a string.')
        }
      }

      if ('mode' in patch && patch.mode !== undefined) {
        if (patch.mode !== 'default' && patch.mode !== 'cohort')
          throw new BadRequest("Block mode must be 'default' or 'cohort'.")
        clean.mode = patch.mode
      }

      if ('goal' in patch && patch.goal !== undefined) {
        if (patch.goal === null) {
          clean.goal = undefined
        }
        else if (typeof patch.goal === 'object' && !Array.isArray(patch.goal)) {
          const g = patch.goal as Record<string, unknown>
          const val = Number(g.value)
          if (!Number.isFinite(val))
            throw new BadRequest('Block goal.value must be a finite number.')
          const goal: GoalConfig = {
            value: val,
            ...(typeof g.label === 'string' && g.label.trim() ? { label: g.label.trim().slice(0, 80) } : {}),
          }
          clean.goal = goal
        }
        else {
          throw new BadRequest('Block goal must be an object or null.')
        }
      }

      if ('thresholds' in patch && patch.thresholds !== undefined) {
        if (patch.thresholds === null) {
          clean.thresholds = undefined
        }
        else if (Array.isArray(patch.thresholds)) {
          const parsed: TableThreshold[] = []
          for (const item of patch.thresholds.slice(0, 20)) {
            if (!item || typeof item !== 'object')
              continue
            const t = item as Record<string, unknown>
            const val = Number(t.value)
            if (typeof t.op === 'string' && THRESHOLD_OPS.has(t.op) && typeof t.tone === 'string' && THRESHOLD_TONES.has(t.tone) && Number.isFinite(val)) {
              parsed.push({
                ...(typeof t.column === 'string' && t.column.trim() ? { column: t.column.trim() } : {}),
                op: t.op as TableThreshold['op'],
                value: val,
                tone: t.tone as TableThreshold['tone'],
              })
            }
          }
          clean.thresholds = parsed
        }
        else {
          throw new BadRequest('Block thresholds must be an array or null.')
        }
      }

      if ('query' in patch && patch.query !== undefined) {
        if (patch.query === null) {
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
      let revision: RevisionRecord | undefined
      if (services.revisions) {
        const blocks = await store.blocks(report.id, true)
        revision = await services.revisions.snapshot(report.id, blocks)
      }

      return revision ? { published: true as const, revision } : { published: true as const }
    },

    async index() {
      return { reports: await store.list() }
    },

    async show(slug, published = true, range, options) {
      const report = await locate(slug)
      const blocks = await store.blocks(report.id, published)

      return {
        report,
        blocks: await runner.report(blocks, report.timezone ?? timezone, range, options),
      }
    },

    schema() {
      return registry.choices()
    },

    async drillThrough(slug, blockId, range, options = {}) {
      const report = await locate(slug)
      const blocks = await store.blocks(report.id, true)
      const block = blocks.find(b => b.id === blockId)
      if (!block)
        throw new NotFound(`No block ${blockId} on '${slug}'.`)

      return runner.drillThrough(block, range, {
        ...options,
        timezone: options.timezone ?? report.timezone ?? timezone,
      })
    },

    async download(slug, format, range, published = true, options) {
      const normalizedFormat = typeof format === 'string' ? format.trim().toLowerCase() : ''
      if (normalizedFormat !== 'csv' && normalizedFormat !== 'xlsx')
        throw new NotFound(`Reports export as csv or xlsx, not '${format}'.`)

      const report = await locate(slug)
      const blocks = await runner.report(await store.blocks(report.id, published), report.timezone ?? timezone, range, options)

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

    async createShare(slug, input = {}) {
      if (!services.shares)
        throw new ReadOnly('Share links are not enabled on this report store.')
      const report = await locate(slug)
      return services.shares.create({
        reportId: report.id,
        reportSlug: report.slug,
        ...input,
      })
    },

    async listShares(slug) {
      if (!services.shares)
        throw new ReadOnly('Share links are not enabled on this report store.')
      const report = await locate(slug)
      return { shares: await services.shares.list(report.id) }
    },

    async revokeShare(shareId) {
      if (!services.shares)
        throw new ReadOnly('Share links are not enabled on this report store.')
      const ok = await services.shares.revoke(shareId)
      if (!ok)
        throw new NotFound(`No share link ${shareId}.`)
      return { revoked: true as const }
    },

    async showShared(token, range, options = {}) {
      if (!services.shares)
        throw new NotFound('Shared reports are not enabled.')
      const share = await services.shares.resolve(token)
      if (!share)
        throw new NotFound('This share link is invalid or has expired.')
      const report = await locate(share.reportSlug)
      const blocks = await store.blocks(report.id, true)
      // Locked share scope, filters, and range take precedence over caller query parameters.
      const effectiveRange = share.range ?? range
      const effectiveScope: ScopeMap | undefined = share.scope
        ? { ...(options.scope ?? {}), ...share.scope }
        : options.scope
      const effectiveFilters: ScopeMap | undefined = share.filters
        ? { ...(options.reportFilters ?? {}), ...share.filters }
        : options.reportFilters
      const rendered = await runner.report(blocks, report.timezone ?? timezone, effectiveRange, {
        ...options,
        scope: effectiveScope,
        reportFilters: effectiveFilters,
      })
      return {
        report,
        blocks: rendered,
        share: { id: share.id, label: share.label, expiresAt: share.expiresAt },
      }
    },

    async revisions(slug) {
      if (!services.revisions)
        throw new ReadOnly('Revision history is not enabled on this report store.')
      const report = await locate(slug)
      return { revisions: await services.revisions.history(report.id) }
    },

    async restoreRevision(slug, revisionId) {
      mustWrite()
      if (!services.revisions || !store.restoreBlocks)
        throw new ReadOnly('Revision restore is not enabled on this report store.')
      const report = await locate(slug)
      const revision = await services.revisions.find(report.id, revisionId)
      if (!revision)
        throw new NotFound(`No revision ${revisionId} on '${slug}'.`)
      await store.restoreBlocks(report.id, revision.blocks)
      return { restored: true as const, revision }
    },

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

function readCompareMode(value: unknown): CompareMode | undefined {
  if (typeof value === 'boolean')
    return value
  if (value === 'previous' || value === 'yoy' || value === 'mom')
    return value
  return undefined
}

/** The query a builder panel posts, validated and narrowed before it reaches storage. */
export function readQuery(input: Record<string, unknown>): BlockQuery {
  const rawGrain = typeof input.grain === 'string' && (GRAINS as readonly string[]).includes(input.grain)
    ? input.grain as Grain
    : undefined

  const rawPreset = typeof input.preset === 'string' && (DATE_PRESETS as readonly string[]).includes(input.preset)
    ? input.preset as DatePreset
    : undefined

  const rawSort = typeof input.sort === 'string' && SORT_ORDERS.has(input.sort)
    ? input.sort as SortOrder
    : undefined

  const rawLimit = input.limit !== undefined && input.limit !== null && input.limit !== '' && typeof input.limit !== 'boolean'
    ? Number(input.limit)
    : undefined
  const limit = rawLimit !== undefined && Number.isFinite(rawLimit) && rawLimit > 0
    ? Math.floor(rawLimit)
    : undefined

  const rawRolling = input.rollingWindow !== undefined && input.rollingWindow !== null && input.rollingWindow !== '' && typeof input.rollingWindow !== 'boolean'
    ? Number(input.rollingWindow)
    : undefined
  const rollingWindow = rawRolling !== undefined && Number.isFinite(rawRolling) && rawRolling >= 2
    ? Math.min(90, Math.floor(rawRolling))
    : undefined

  const measures = Array.isArray(input.measures)
    ? input.measures
        .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
        .map(m => m.trim())
        .slice(0, 10)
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

  const compare = readCompareMode(input.compare)
  const secondaryDimension = readDimensionRef(input.secondaryDimension)

  return {
    model: readStringField(input.model),
    measure: readStringField(input.measure),
    ...(measures && measures.length > 0 ? { measures } : {}),
    dimension: readDimensionRef(input.dimension),
    ...(secondaryDimension ? { secondaryDimension } : {}),
    time: readTimeRef(input.time),
    grain: rawGrain,
    from: readOptionalDateString(input.from),
    to: readOptionalDateString(input.to),
    ...(rawPreset ? { preset: rawPreset } : {}),
    filters,
    limit,
    ...(rawSort ? { sort: rawSort } : {}),
    ...(typeof input.otherBucket === 'boolean' ? { otherBucket: input.otherBucket } : {}),
    ...(typeof input.cumulative === 'boolean' ? { cumulative: input.cumulative } : {}),
    ...(rollingWindow !== undefined ? { rollingWindow } : {}),
    ...(compare !== undefined ? { compare } : {}),
  }
}
