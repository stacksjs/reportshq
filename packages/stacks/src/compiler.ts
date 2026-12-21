import type {
  Aggregate,
  BlockFilter,
  BlockQuery,
  CompareMode,
  Dialect,
  DrillThroughOptions,
  DrillThroughResult,
  FormulaOp,
  Grain,
  MeasureDescription,
  PivotResult,
  QueryResult,
  RunOptions,
  ScopeMap,
  Series,
  SortOrder,
  TableColumnMeta,
} from './types'
import { resolveDatePreset } from './presets'
import { Registry, SemanticError } from './semantic'

/**
 * A block's configuration, turned into one query and one answer.
 *
 * Everything reaching SQL comes from the registry rather than from the request:
 * a measure resolves to a described aggregate and column, a dimension to a
 * described column, a grain to one of the closed set of constants. The request
 * supplies keys; the registry supplies identifiers.
 */
export interface Db {
  unsafe: (query: string, values?: unknown[]) => Promise<any[]>
}

const MAX_FILTERS = 50
const MAX_IN_VALUES = 500
const MAX_TOTAL_BINDINGS = 900
const MAX_MULTI_MEASURES = 10
const MAX_DRILL_LIMIT = 200
const DEFAULT_DRILL_LIMIT = 50
const DEFAULT_DIMENSION_LIMIT = 500
const MAX_DIMENSION_LIMIT = 500
const MAX_TIME_LIMIT = 10_000

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,6}))?)?(?:(Z)|([+-])(\d{2}):?(\d{2}))?)?$/
const COLUMN_IDENTIFIER_RE = /^[A-Za-z_][\w$]*$/
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const

interface ParsedDateBound {
  epochMs: number
  isoUtc: string
  mysqlUtc: string
}

function formatUtcIso(date: Date): string {
  const iso = date.toISOString()
  return iso.endsWith('.000Z') ? `${iso.slice(0, 19)}Z` : iso
}

function formatMysqlUtc(date: Date): string {
  const iso = date.toISOString()
  const base = iso.slice(0, 19).replace('T', ' ')
  return iso.endsWith('.000Z') ? base : `${base}.${iso.slice(20, 23)}`
}

/**
 * Convert a naive wall-clock date/time in `timezone` into a UTC epoch ms.
 * Two-pass adjustment converges accurately across DST transitions.
 */
function zonedWallClockToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  ms: number,
  timezone: string,
): number {
  const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, second, ms)
  if (timezone === 'UTC')
    return naiveUtcMs

  const firstOffset = offsetMinutes(timezone, new Date(naiveUtcMs).toISOString())
  const firstGuess = naiveUtcMs - firstOffset * 60_000
  const secondOffset = offsetMinutes(timezone, new Date(firstGuess).toISOString())
  return naiveUtcMs - secondOffset * 60_000
}

function parseDateBound(
  raw: unknown,
  label: string,
  timezone: string,
  dateOnlyExclusiveNextDay = false,
): ParsedDateBound {
  if (typeof raw !== 'string')
    throw new SemanticError(`'${label}' must be an ISO-8601 date string.`)

  const trimmed = raw.trim()
  const match = ISO_DATE_RE.exec(trimmed)
  if (!match)
    throw new SemanticError(`'${trimmed}' is not a valid ISO-8601 date for '${label}'.`)

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hasTime = match[4] !== undefined
  const hour = hasTime ? Number(match[4]) : 0
  const minute = hasTime ? Number(match[5]) : 0
  const second = match[6] !== undefined ? Number(match[6]) : 0
  const ms = match[7] !== undefined ? Number(match[7].slice(0, 3).padEnd(3, '0')) : 0

  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59)
    throw new SemanticError(`'${trimmed}' is not a valid calendar date for '${label}'.`)

  const check = new Date(Date.UTC(year, month - 1, day, hour, minute, second, ms))
  if (
    check.getUTCFullYear() !== year
    || check.getUTCMonth() !== month - 1
    || check.getUTCDate() !== day
  ) {
    throw new SemanticError(`'${trimmed}' is not a valid calendar date for '${label}'.`)
  }

  let epochMs: number
  if (match[8] === 'Z') {
    epochMs = check.getTime()
  }
  else if (match[9]) {
    const sign = match[9] === '+' ? 1 : -1
    const tzH = Number(match[10])
    const tzM = Number(match[11])
    if (tzH > 23 || tzM > 59)
      throw new SemanticError(`'${trimmed}' has an invalid timezone offset for '${label}'.`)
    const offsetMs = sign * (tzH * 60 + tzM) * 60_000
    epochMs = check.getTime() - offsetMs
  }
  else if (!hasTime) {
    const nextDay = dateOnlyExclusiveNextDay
      ? new Date(Date.UTC(year, month - 1, day + 1))
      : check
    if (nextDay.getUTCFullYear() > 9999)
      throw new SemanticError(`'${trimmed}' is out of supported date range for '${label}'.`)
    epochMs = zonedWallClockToUtcMs(
      nextDay.getUTCFullYear(),
      nextDay.getUTCMonth() + 1,
      nextDay.getUTCDate(),
      0,
      0,
      0,
      0,
      timezone,
    )
  }
  else {
    epochMs = check.getTime()
  }

  const utc = new Date(epochMs)
  return {
    epochMs,
    isoUtc: formatUtcIso(utc),
    mysqlUtc: formatMysqlUtc(utc),
  }
}

function isScalarFilterValue(value: unknown): value is string | number | boolean {
  if (typeof value === 'string' || typeof value === 'boolean')
    return true
  return typeof value === 'number' && Number.isFinite(value)
}

function sanitizeAliasHint(hint: string): string {
  const cleaned = hint.replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '')
  return (cleaned || 'rel').slice(0, 48)
}

function unqualifiedTableName(table: string): string {
  const dot = table.lastIndexOf('.')
  return dot >= 0 ? table.slice(dot + 1) : table
}

function evalFormula(op: FormulaOp, left: number, right: number): number {
  switch (op) {
    case 'ratio':
      return right === 0 ? 0 : left / right
    case 'add':
      return left + right
    case 'subtract':
      return left - right
    case 'multiply':
      return left * right
  }
}

function shiftBoundByMode(
  fromBound: ParsedDateBound,
  toBound: ParsedDateBound,
  mode: 'previous' | 'yoy' | 'mom',
): { prevFrom: ParsedDateBound, prevTo: ParsedDateBound } | null {
  if (mode === 'previous') {
    const spanMs = toBound.epochMs - fromBound.epochMs
    const prevFromMs = fromBound.epochMs - spanMs
    const prevFromDate = new Date(prevFromMs)
    if (Number.isNaN(prevFromMs) || prevFromDate.getUTCFullYear() < 1 || prevFromDate.getUTCFullYear() > 9999)
      return null
    return {
      prevFrom: { epochMs: prevFromMs, isoUtc: formatUtcIso(prevFromDate), mysqlUtc: formatMysqlUtc(prevFromDate) },
      prevTo: fromBound,
    }
  }

  const shiftDate = (epochMs: number): ParsedDateBound | null => {
    const dt = new Date(epochMs)
    if (mode === 'yoy')
      dt.setUTCFullYear(dt.getUTCFullYear() - 1)
    else
      dt.setUTCMonth(dt.getUTCMonth() - 1)
    const y = dt.getUTCFullYear()
    if (Number.isNaN(dt.getTime()) || y < 1 || y > 9999)
      return null
    return { epochMs: dt.getTime(), isoUtc: formatUtcIso(dt), mysqlUtc: formatMysqlUtc(dt) }
  }

  const prevFrom = shiftDate(fromBound.epochMs)
  const prevTo = shiftDate(toBound.epochMs)
  if (!prevFrom || !prevTo || prevFrom.epochMs >= prevTo.epochMs)
    return null
  return { prevFrom, prevTo }
}

function normalizeCompareMode(compare: CompareMode | undefined): 'previous' | 'yoy' | 'mom' | null {
  if (!compare)
    return null
  if (compare === true || compare === 'previous')
    return 'previous'
  if (compare === 'yoy' || compare === 'mom')
    return compare
  return null
}

function formatDayOfWeekBucket(raw: unknown): string {
  const num = Number(raw)
  if (Number.isInteger(num) && num >= 1 && num <= 7)
    return DAY_NAMES[num - 1]!
  return String(raw)
}

function applyPostTransforms(series: Series[], query: BlockQuery): void {
  if (query.cumulative) {
    for (const s of series) {
      let running = 0
      s.points = s.points.map((pt) => {
        running += pt.value
        return { t: pt.t, value: running }
      })
      s.total = running
    }
  }

  if (typeof query.rollingWindow === 'number' && Number.isFinite(query.rollingWindow) && query.rollingWindow >= 2) {
    const win = Math.max(2, Math.min(90, Math.floor(query.rollingWindow)))
    for (const s of series) {
      const vals = s.points.map(pt => pt.value)
      s.points = s.points.map((pt, idx) => {
        const start = Math.max(0, idx - win + 1)
        let sum = 0
        for (let i = start; i <= idx; i++)
          sum += vals[i]!
        return { t: pt.t, value: sum / (idx - start + 1) }
      })
    }
  }
}

const NULL_KEY_PREFIX = '\u0000__null__'

export class Compiler {
  private readonly readDb: Db

  constructor(
    private readonly registry: Registry,
    private readonly db: Db,
    private readonly dialect: Dialect = 'sqlite',
    replicaDb?: Db,
  ) {
    this.readDb = replicaDb ?? db
  }

  hasTimeColumn(modelKey: string): boolean {
    return this.registry.hasTime(modelKey)
  }

  /**
   * Dry-validate a query against the semantic registry, date bounds, joins,
   * fan-out rules, and filter operators without executing SQL.
   */
  validate(query: BlockQuery, timezone = 'UTC', options: RunOptions = {}): void {
    const validTz = validTimezone(timezone)
    const normalized = this.normalizeQueryWithOptions(query, validTz, options)
    this.registry.model(normalized.model)

    const measureKeys = this.resolveMeasureList(normalized)
    for (const mKey of measureKeys) {
      const m = this.registry.measure(normalized.model, mKey)
      if (m.filter)
        this.validateMeasureFilters(normalized.model, m.filter)
    }

    const timeModel = normalized.time?.model ?? normalized.model
    if (normalized.time && timeModel !== normalized.model) {
      throw new SemanticError(
        `A report buckets by a date on the model it measures. '${normalized.time.key}' belongs to '${timeModel}', not '${normalized.model}'.`,
      )
    }
    if (normalized.time) {
      this.registry.timeInfo(normalized.model, normalized.time.key)
      if (normalized.grain !== undefined)
        Registry.grain(normalized.grain)
    }

    const fromBound = normalized.from !== undefined && normalized.from !== ''
      ? parseDateBound(normalized.from, 'from', validTz, false)
      : undefined
    const toBound = normalized.to !== undefined && normalized.to !== ''
      ? parseDateBound(normalized.to, 'to', validTz, true)
      : undefined
    if (fromBound && toBound && fromBound.epochMs > toBound.epochMs)
      throw new SemanticError(`'from' (${normalized.from}) cannot be later than 'to' (${normalized.to}).`)
    if (fromBound || toBound)
      this.timeColumn(normalized)

    const checkDim = (dim: { model?: string, key: string, relation?: string } | undefined) => {
      if (!dim)
        return
      const dimModel = dim.model ?? normalized.model
      if (dimModel !== normalized.model || dim.relation !== undefined) {
        const rel = this.registry.relation(normalized.model, dimModel, dim.relation)
        if (rel.fansOut) {
          throw new SemanticError(
            `'${normalized.measure}' reads several rows per one ${normalized.model} once joined to ${dimModel}, so aggregating it would count each ${normalized.model} more than once. Measure ${dimModel} instead.`,
          )
        }
      }
      this.registry.dimension(dimModel, dim.key)
    }
    checkDim(normalized.dimension)
    checkDim(normalized.secondaryDimension)

    const filters = normalized.filters ?? []
    if (filters.length > MAX_FILTERS)
      throw new SemanticError(`A query may carry at most ${MAX_FILTERS} filters.`)
    for (const filter of filters) {
      if (!filter || typeof filter !== 'object' || typeof filter.op !== 'string' || !Object.hasOwn(OPERATORS, filter.op))
        throw new SemanticError(`'${String(filter?.op)}' is not a filter operator. Use one of: ${Object.keys(OPERATORS).join(', ')}.`)
      const fModel = filter.model ?? normalized.model
      if (fModel !== normalized.model || filter.relation !== undefined) {
        const rel = this.registry.relation(normalized.model, fModel, filter.relation)
        if (rel.fansOut) {
          throw new SemanticError(
            `'${normalized.measure}' reads several rows per one ${normalized.model} once joined to ${fModel}, so aggregating it would count each ${normalized.model} more than once. Measure ${fModel} instead.`,
          )
        }
      }
      const desc = this.registry.model(fModel)
      if (!Object.hasOwn(desc.dimensions, filter.key) && !Object.hasOwn(desc.time, filter.key))
        this.registry.dimension(fModel, filter.key)
    }
  }

  async run(query: BlockQuery, timezone = 'UTC', options: RunOptions = {}): Promise<QueryResult> {
    const validTz = validTimezone(timezone)
    const normalized = this.normalizeQueryWithOptions(query, validTz, options)

    // 1. Multi-measure mode (e.g. multi-column table or dual-axis combo chart).
    const measureList = this.resolveMeasureList(normalized)
    if (measureList.length > 1)
      return this.runMultiMeasure(normalized, measureList, validTz, options)

    // 2. 2D Pivot table mode (`dimension` + `secondaryDimension`, without time).
    if (normalized.dimension && normalized.secondaryDimension && !normalized.time)
      return this.runPivot(normalized, validTz, options)

    // 3. Formula / calculated measure mode.
    const measure = this.registry.measure(normalized.model, normalized.measure)
    if (measure.formula)
      return this.runFormulaMeasure(normalized, measure, validTz, options)

    return this.runSingleAggregate(normalized, measure, validTz, options)
  }

  /**
   * Fetch underlying rows for a clicked chart point / slice, projected strictly
   * to the model's allowlisted `drillThroughColumns` (never `SELECT *`).
   */
  async drillThrough(query: BlockQuery, options: DrillThroughOptions = {}): Promise<DrillThroughResult> {
    const validTz = validTimezone(options.timezone ?? 'UTC')
    const runOpts: RunOptions = {
      scope: options.scope,
      viewer: options.viewer,
      reportFilters: options.reportFilters,
    }
    const normalized = this.normalizeQueryWithOptions(query, validTz, runOpts)
    const model = this.registry.model(normalized.model)
    const allowedColumns = this.registry.drillThroughColumns(normalized.model)
    if (allowedColumns.length === 0)
      throw new SemanticError(`Model '${normalized.model}' has no allowlisted columns for drill-through.`)

    const baseTable = this.qTable(model.table)
    const { ensureJoin, renderJoins } = this.createJoinManager(normalized, baseTable)

    const fromBound = normalized.from !== undefined && normalized.from !== ''
      ? parseDateBound(normalized.from, 'from', validTz, false)
      : undefined
    const toBound = normalized.to !== undefined && normalized.to !== ''
      ? parseDateBound(normalized.to, 'to', validTz, true)
      : undefined
    if (fromBound && toBound && fromBound.epochMs > toBound.epochMs)
      throw new SemanticError(`'from' (${normalized.from}) cannot be later than 'to' (${normalized.to}).`)

    let dimensionRef = baseTable
    let dimCol: string | undefined
    if (normalized.dimension) {
      const dimModel = normalized.dimension.model ?? normalized.model
      if (dimModel !== normalized.model || normalized.dimension.relation !== undefined)
        dimensionRef = ensureJoin(dimModel, normalized.dimension.relation, true)
      dimCol = `${dimensionRef}.${this.q(this.registry.dimension(dimModel, normalized.dimension.key))}`
    }

    let bucketExpr: string | undefined
    let timeColForNotNull: string | undefined
    const grain = normalized.time ? (normalized.grain !== undefined ? Registry.grain(normalized.grain) : 'day') : undefined
    if (normalized.time) {
      const timeInfo = this.registry.timeInfo(normalized.model, normalized.time.key)
      const timeCol = `${baseTable}.${this.q(timeInfo.column)}`
      timeColForNotNull = timeCol
      bucketExpr = this.bucket(timeCol, grain!, validTz, fromBound?.isoUtc ?? toBound?.isoUtc, timeInfo.tz)
    }

    for (const filter of normalized.filters ?? []) {
      if (filter && typeof filter === 'object') {
        const fModel = filter.model ?? normalized.model
        if (fModel !== normalized.model || filter.relation !== undefined)
          ensureJoin(fModel, filter.relation, true)
      }
    }

    const buildDrillWhere = (): { join: string, where: string, values: unknown[] } => {
      const values: unknown[] = []
      const pushValue = (val: unknown): string => {
        if (values.length >= MAX_TOTAL_BINDINGS)
          throw new SemanticError(`A query may bind at most ${MAX_TOTAL_BINDINGS} parameters.`)
        values.push(val)
        return this.dialect === 'postgres' ? `$${values.length}` : '?'
      }
      const joinSql = renderJoins(false, pushValue)
      const { where } = this.buildWhere(
        normalized,
        baseTable,
        fromBound,
        toBound,
        ensureJoin,
        pushValue,
        timeColForNotNull,
        runOpts,
        (push) => {
          const extra: string[] = []
          if (options.dimensionValue !== undefined && dimCol) {
            if (options.dimensionValue === null || options.dimensionValue === '(none)')
              extra.push(`${dimCol} IS NULL`)
            else
              extra.push(`${dimCol} = ${push(options.dimensionValue)}`)
          }

          if (options.bucket !== undefined && options.bucket !== '' && bucketExpr) {
            if (grain === 'day_of_week') {
              const dayIdx = DAY_NAMES.indexOf(options.bucket as typeof DAY_NAMES[number])
              const target = dayIdx >= 0 ? dayIdx + 1 : Number(options.bucket)
              if (Number.isFinite(target))
                extra.push(`${bucketExpr} = ${push(target)}`)
            }
            else {
              extra.push(`${bucketExpr} = ${push(options.bucket)}`)
            }
          }
          return extra
        },
      )
      return { join: joinSql, where, values }
    }

    const limit = typeof options.limit === 'number' && Number.isFinite(options.limit)
      ? Math.max(1, Math.min(MAX_DRILL_LIMIT, Math.floor(options.limit)))
      : DEFAULT_DRILL_LIMIT
    const offset = typeof options.offset === 'number' && Number.isFinite(options.offset)
      ? Math.max(0, Math.floor(options.offset))
      : 0

    const parts = buildDrillWhere()
    const selectList = allowedColumns.map(c => `${baseTable}.${this.q(c)} AS ${this.q(c)}`).join(', ')
    const orderBy = timeColForNotNull ? ` ORDER BY ${timeColForNotNull} DESC` : ''
    const dataSql = `SELECT ${selectList} FROM ${baseTable}${parts.join}${parts.where}${orderBy} LIMIT ${limit} OFFSET ${offset}`
    const countSql = `SELECT COUNT(*) AS total FROM ${baseTable}${parts.join}${parts.where}`

    const [rows, countRows] = await Promise.all([
      this.readDb.unsafe(dataSql, parts.values),
      this.readDb.unsafe(countSql, parts.values),
    ])

    const totalRaw = countRows?.[0]?.total
    const total = totalRaw !== undefined && totalRaw !== null && Number.isFinite(Number(totalRaw)) ? Number(totalRaw) : 0

    return {
      columns: allowedColumns,
      rows: (rows ?? []).map((row) => {
        const out: Record<string, unknown> = {}
        for (const col of allowedColumns)
          out[col] = row?.[col] ?? null
        return out
      }),
      total,
      limit,
      offset,
    }
  }

  private resolveMeasureList(query: BlockQuery): string[] {
    const keys: string[] = [query.measure]
    if (Array.isArray(query.measures)) {
      for (const extra of query.measures) {
        if (typeof extra === 'string' && extra.trim() && !keys.includes(extra))
          keys.push(extra)
      }
    }
    if (keys.length > MAX_MULTI_MEASURES)
      throw new SemanticError(`A block may request at most ${MAX_MULTI_MEASURES} measures at once.`)
    return keys
  }

  private normalizeQueryWithOptions(query: BlockQuery, validTz: string, options: RunOptions): BlockQuery {
    let from = query.from
    let to = query.to
    if (query.preset && !from && !to) {
      const resolved = resolveDatePreset(query.preset, validTz)
      from = resolved.from
      to = resolved.to
    }

    // Fan out dashboard-level `reportFilters` onto this model only for keys this model declares.
    const extraFilters: BlockFilter[] = []
    if (options.reportFilters && this.registry.has(query.model)) {
      const model = this.registry.model(query.model)
      for (const [key, rawVal] of Object.entries(options.reportFilters)) {
        if (rawVal === undefined || rawVal === '')
          continue
        if (!Object.hasOwn(model.dimensions, key) && !Object.hasOwn(model.time, key))
          continue
        if (Array.isArray(rawVal)) {
          const clean = rawVal.filter(v => v !== undefined && v !== '')
          if (clean.length > 0)
            extraFilters.push({ key, op: 'in', value: clean })
        }
        else {
          extraFilters.push({ key, op: '=', value: rawVal })
        }
      }
    }

    const mergedFilters = extraFilters.length > 0
      ? [...(query.filters ?? []), ...extraFilters]
      : query.filters

    return {
      ...query,
      ...(from !== undefined ? { from } : {}),
      ...(to !== undefined ? { to } : {}),
      ...(mergedFilters ? { filters: mergedFilters } : {}),
    }
  }

  private async runMultiMeasure(
    query: BlockQuery,
    measureKeys: string[],
    validTz: string,
    options: RunOptions,
  ): Promise<QueryResult> {
    const legResults = await Promise.all(
      measureKeys.map((measureKey) => {
        const subQuery: BlockQuery = { ...query, measure: measureKey, measures: undefined }
        return this.run(subQuery, validTz, options)
      }),
    )

    const primary = legResults[0]!
    const bucketOrder: string[] = []
    const seenBuckets = new Set<string>()
    for (const res of legResults) {
      for (const s of res.series) {
        for (const pt of s.points) {
          if (!seenBuckets.has(pt.t)) {
            seenBuckets.add(pt.t)
            bucketOrder.push(pt.t)
          }
        }
      }
    }
    if (query.time && query.grain !== 'day_of_week')
      bucketOrder.sort((a, b) => a.localeCompare(b))

    const columns: TableColumnMeta[] = measureKeys.map((mKey, i) => {
      const meta = this.registry.measure(query.model, mKey)
      return {
        key: mKey,
        label: mKey.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
        ...(meta.unit ?? legResults[i]?.unit ? { unit: meta.unit ?? legResults[i]?.unit } : {}),
      }
    })

    const valueByMeasureAndBucket = measureKeys.map((_, idx) => {
      const map = new Map<string, number>()
      const res = legResults[idx]!
      for (const s of res.series) {
        for (const pt of s.points)
          map.set(pt.t, (map.get(pt.t) ?? 0) + pt.value)
      }
      return map
    })

    const tableRows: Array<Record<string, string | number | null>> = bucketOrder.map((bucket) => {
      const row: Record<string, string | number | null> = { label: bucket }
      measureKeys.forEach((mKey, idx) => {
        row[mKey] = valueByMeasureAndBucket[idx]!.get(bucket) ?? 0
      })
      return row
    })

    const series: Series[] = measureKeys.map((mKey, idx) => ({
      key: mKey,
      total: legResults[idx]!.total,
      points: bucketOrder.map(t => ({ t, value: valueByMeasureAndBucket[idx]!.get(t) ?? 0 })),
    }))

    return {
      series,
      total: primary.total,
      grain: primary.grain,
      ...(primary.unit ? { unit: primary.unit } : {}),
      comparison: primary.comparison ?? null,
      columns,
      tableRows,
    }
  }

  private async runFormulaMeasure(
    query: BlockQuery,
    measure: MeasureDescription,
    validTz: string,
    options: RunOptions,
  ): Promise<QueryResult> {
    const formula = measure.formula!
    const stripPost = (mKey: string): BlockQuery => ({
      ...query,
      measure: mKey,
      measures: undefined,
      cumulative: undefined,
      rollingWindow: undefined,
      otherBucket: undefined,
      compare: false,
    })

    const [leftRes, rightRes] = await Promise.all([
      this.run(stripPost(formula.left), validTz, options),
      this.run(stripPost(formula.right), validTz, options),
    ])

    const seriesKeys: string[] = []
    const leftSeriesMap = new Map<string, Series>()
    const rightSeriesMap = new Map<string, Series>()

    const isDimOnly = Boolean(query.dimension && !query.time)
    for (const s of leftRes.series) {
      if (!leftSeriesMap.has(s.key))
        seriesKeys.push(s.key)
      leftSeriesMap.set(s.key, s)
    }
    for (const s of rightRes.series) {
      if (!leftSeriesMap.has(s.key) && !rightSeriesMap.has(s.key))
        seriesKeys.push(s.key)
      rightSeriesMap.set(s.key, s)
    }

    const bucketOrder: string[] = []
    const seenBuckets = new Set<string>()
    for (const res of [leftRes, rightRes]) {
      for (const s of res.series) {
        for (const pt of s.points) {
          if (!seenBuckets.has(pt.t)) {
            seenBuckets.add(pt.t)
            bucketOrder.push(pt.t)
          }
        }
      }
    }

    let series: Series[]
    if (isDimOnly) {
      series = seriesKeys.map((key) => {
        const lVal = leftSeriesMap.get(key)?.total ?? 0
        const rVal = rightSeriesMap.get(key)?.total ?? 0
        const val = evalFormula(formula.op, lVal, rVal)
        return { key, total: val, points: [{ t: key, value: val }] }
      })
      series = this.sortDimensionSeries(series, query.sort)
    }
    else if (query.time && query.dimension) {
      series = seriesKeys.map((key) => {
        const lPts = new Map((leftSeriesMap.get(key)?.points ?? []).map(p => [p.t, p.value]))
        const rPts = new Map((rightSeriesMap.get(key)?.points ?? []).map(p => [p.t, p.value]))
        const points = bucketOrder.map(t => ({
          t,
          value: evalFormula(formula.op, lPts.get(t) ?? 0, rPts.get(t) ?? 0),
        }))
        const total = evalFormula(formula.op, leftSeriesMap.get(key)?.total ?? 0, rightSeriesMap.get(key)?.total ?? 0)
        return { key, total, points }
      })
    }
    else {
      const lPts = new Map((leftRes.series[0]?.points ?? []).map(p => [p.t, p.value]))
      const rPts = new Map((rightRes.series[0]?.points ?? []).map(p => [p.t, p.value]))
      const points = bucketOrder.map(t => ({
        t,
        value: evalFormula(formula.op, lPts.get(t) ?? 0, rPts.get(t) ?? 0),
      }))
      const total = evalFormula(formula.op, leftRes.total, rightRes.total)
      series = [{ key: query.measure, total, points }]
    }

    applyPostTransforms(series, query)

    const overallTotal = evalFormula(formula.op, leftRes.total, rightRes.total)
    const result: QueryResult = {
      series,
      total: overallTotal,
      grain: leftRes.grain ?? rightRes.grain,
      ...(measure.unit ? { unit: measure.unit } : {}),
      comparison: null,
    }

    const compareMode = normalizeCompareMode(query.compare)
    if (compareMode && query.from && query.to) {
      const fromBound = parseDateBound(query.from, 'from', validTz, false)
      const toBound = parseDateBound(query.to, 'to', validTz, true)
      const shifted = shiftBoundByMode(fromBound, toBound, compareMode)
      if (shifted) {
        const prevQuery: BlockQuery = {
          ...query,
          from: shifted.prevFrom.isoUtc,
          to: shifted.prevTo.isoUtc,
          compare: false,
          dimension: undefined,
          time: undefined,
        }
        const prevRes = await this.runFormulaMeasure(prevQuery, measure, validTz, options)
        result.comparison = {
          change: prevRes.total === 0 ? null : (overallTotal - prevRes.total) / Math.abs(prevRes.total),
          previousTotal: prevRes.total,
          mode: compareMode,
        }
      }
      else {
        result.comparison = { change: null, mode: compareMode }
      }
    }

    return result
  }

  private async runPivot(
    query: BlockQuery,
    validTz: string,
    options: RunOptions,
  ): Promise<QueryResult> {
    const model = this.registry.model(query.model)
    const measure = this.registry.measure(query.model, query.measure)
    if (measure.formula)
      throw new SemanticError(`Pivot tables currently require a direct aggregate measure, not formula '${query.measure}'.`)
    if (measure.filter)
      this.validateMeasureFilters(query.model, measure.filter)

    const fromBound = query.from !== undefined && query.from !== ''
      ? parseDateBound(query.from, 'from', validTz, false)
      : undefined
    const toBound = query.to !== undefined && query.to !== ''
      ? parseDateBound(query.to, 'to', validTz, true)
      : undefined
    if (fromBound && toBound && fromBound.epochMs > toBound.epochMs)
      throw new SemanticError(`'from' (${query.from}) cannot be later than 'to' (${query.to}).`)

    const baseTable = this.qTable(model.table)
    const { ensureJoin, renderJoins } = this.createJoinManager(query, baseTable)

    const rowDimModel = query.dimension!.model ?? query.model
    const rowDimRef = rowDimModel !== query.model || query.dimension!.relation !== undefined
      ? ensureJoin(rowDimModel, query.dimension!.relation, false)
      : baseTable
    const rowDimCol = `${rowDimRef}.${this.q(this.registry.dimension(rowDimModel, query.dimension!.key))}`

    const colDimModel = query.secondaryDimension!.model ?? query.model
    const colDimRef = colDimModel !== query.model || query.secondaryDimension!.relation !== undefined
      ? ensureJoin(colDimModel, query.secondaryDimension!.relation, false)
      : baseTable
    const colDimCol = `${colDimRef}.${this.q(this.registry.dimension(colDimModel, query.secondaryDimension!.key))}`

    for (const filter of query.filters ?? []) {
      if (filter && typeof filter === 'object') {
        const fModel = filter.model ?? query.model
        if (fModel !== query.model || filter.relation !== undefined)
          ensureJoin(fModel, filter.relation, true)
      }
    }

    const values: unknown[] = []
    const pushValue = (val: unknown): string => {
      if (values.length >= MAX_TOTAL_BINDINGS)
        throw new SemanticError(`A query may bind at most ${MAX_TOTAL_BINDINGS} parameters.`)
      values.push(val)
      return this.dialect === 'postgres' ? `$${values.length}` : '?'
    }

    const valueExpr = this.measureAggregateExpr(measure, query.model, baseTable, pushValue)
    const joinSql = renderJoins(false, pushValue)
    const { where } = this.buildWhere(query, baseTable, fromBound, toBound, ensureJoin, pushValue, undefined, options)
    const limit = typeof query.limit === 'number' && Number.isFinite(query.limit)
      ? Math.max(1, Math.min(MAX_DIMENSION_LIMIT, Math.floor(query.limit)))
      : MAX_DIMENSION_LIMIT

    const sql = `SELECT ${rowDimCol} AS row_key, ${colDimCol} AS col_key, ${valueExpr} AS value FROM ${baseTable}${joinSql}${where} GROUP BY ${rowDimCol}, ${colDimCol} ORDER BY 1 ASC, 2 ASC LIMIT ${limit}`
    const dbRows = await this.readDb.unsafe(sql, values)

    const rowSet = new Set<string>()
    const colSet = new Set<string>()
    const cells: Record<string, Record<string, number>> = {}
    const rowTotals: Record<string, number> = {}
    const colTotals: Record<string, number> = {}
    let grandTotal = 0

    for (const r of dbRows ?? []) {
      const rk = r.row_key === null || r.row_key === undefined ? '(none)' : String(r.row_key)
      const ck = r.col_key === null || r.col_key === undefined ? '(none)' : String(r.col_key)
      const val = r.value === null || r.value === undefined || !Number.isFinite(Number(r.value)) ? 0 : Number(r.value)
      rowSet.add(rk)
      colSet.add(ck)
      cells[rk] ??= {}
      cells[rk]![ck] = val
      rowTotals[rk] = (rowTotals[rk] ?? 0) + val
      colTotals[ck] = (colTotals[ck] ?? 0) + val
      grandTotal += val
    }

    const rows = [...rowSet].sort((a, b) => (rowTotals[b] ?? 0) - (rowTotals[a] ?? 0) || a.localeCompare(b))
    const columns = [...colSet].sort((a, b) => a.localeCompare(b))
    for (const rk of rows) {
      cells[rk] ??= {}
      for (const ck of columns)
        cells[rk]![ck] ??= 0
    }

    const pivot: PivotResult = { rows, columns, cells, rowTotals, colTotals, grandTotal }
    const series: Series[] = columns.map(ck => ({
      key: ck,
      total: colTotals[ck] ?? 0,
      points: rows.map(rk => ({ t: rk, value: cells[rk]?.[ck] ?? 0 })),
    }))

    return {
      series,
      total: grandTotal,
      ...(measure.unit ? { unit: measure.unit } : {}),
      comparison: null,
      pivot,
    }
  }

  private createJoinManager(query: BlockQuery, baseTable: string) {
    const model = this.registry.model(query.model)
    const usedAliases = new Set<string>([model.table, unqualifiedTableName(model.table)])

    const allocateAlias = (table: string, hint: string): { ref: string, decl: string } => {
      const bare = unqualifiedTableName(table)
      if (!usedAliases.has(table) && !usedAliases.has(bare)) {
        usedAliases.add(table)
        usedAliases.add(bare)
        const ref = this.qTable(table)
        return { ref, decl: ref }
      }
      const safeHint = sanitizeAliasHint(hint)
      let candidate = `rhq_${safeHint}`
      let suffix = 2
      while (usedAliases.has(candidate)) {
        candidate = `rhq_${safeHint}_${suffix++}`
      }
      usedAliases.add(candidate)
      const ref = this.q(candidate)
      return { ref, decl: `${this.qTable(table)} AS ${ref}` }
    }

    interface ResolvedJoin {
      ref: string
      usedByFilter: boolean
      buildClause: (pushValue: (val: unknown) => string) => string
    }
    const resolvedJoins = new Map<string, ResolvedJoin>()

    const ensureJoin = (targetModel: string, relationName: string | undefined, usedByFilter: boolean): string => {
      const relation = this.registry.relation(query.model, targetModel, relationName)

      if (relation.fansOut) {
        throw new SemanticError(
          `'${query.measure}' reads several rows per one ${query.model} once joined to ${targetModel}, so aggregating it would count each ${query.model} more than once. Measure ${targetModel} instead.`,
        )
      }

      const joinKey = `${targetModel}\u0000${relation.name}`
      const existing = resolvedJoins.get(joinKey)
      if (existing) {
        if (usedByFilter)
          existing.usedByFilter = true
        return existing.ref
      }

      const targetDesc = this.registry.has(targetModel) ? this.registry.model(targetModel) : undefined
      let targetRef = ''
      let buildClause: (pushValue: (val: unknown) => string) => string

      const targetScopeConditions = (ref: string, pushValue: (val: unknown) => string): string => {
        if (!targetDesc)
          return ''
        const extra: string[] = []
        if (targetDesc.softDeleteColumn)
          extra.push(`${ref}.${this.q(targetDesc.softDeleteColumn)} IS NULL`)
        if (targetDesc.where) {
          for (const [column, value] of Object.entries(targetDesc.where)) {
            const col = `${ref}.${this.q(column)}`
            if (value === null)
              extra.push(`${col} IS NULL`)
            else
              extra.push(`${col} = ${pushValue(value)}`)
          }
        }
        return extra.length ? ` AND ${extra.join(' AND ')}` : ''
      }

      if (relation.through) {
        const through = allocateAlias(relation.through.table, `through_${relation.name}`)
        const target = allocateAlias(relation.table, relation.name)
        targetRef = target.ref
        const throughOn = `${through.ref}.${this.q(relation.through.foreignKey)} = ${baseTable}.${this.q(relation.through.ownerKey ?? 'id')}`
        const targetOn = `${target.ref}.${this.q(relation.ownerKey ?? 'id')} = ${through.ref}.${this.q(relation.foreignKey)}`
        buildClause = pushValue =>
          ` LEFT JOIN ${through.decl} ON ${throughOn}`
          + ` LEFT JOIN ${target.decl} ON ${targetOn}${targetScopeConditions(target.ref, pushValue)}`
      }
      else {
        const target = allocateAlias(relation.table, relation.name)
        targetRef = target.ref
        const targetOn = `${target.ref}.${this.q(relation.ownerKey ?? 'id')} = ${baseTable}.${this.q(relation.foreignKey)}`
        buildClause = pushValue =>
          ` LEFT JOIN ${target.decl} ON ${targetOn}${targetScopeConditions(target.ref, pushValue)}`
      }

      resolvedJoins.set(joinKey, { ref: targetRef, usedByFilter, buildClause })
      return targetRef
    }

    const renderJoins = (filterOnly: boolean, pushValue: (val: unknown) => string): string => {
      let out = ''
      for (const entry of resolvedJoins.values()) {
        if (!filterOnly || entry.usedByFilter)
          out += entry.buildClause(pushValue)
      }
      return out
    }

    return { ensureJoin, renderJoins }
  }

  private async runSingleAggregate(
    query: BlockQuery,
    measure: MeasureDescription,
    validTz: string,
    options: RunOptions,
  ): Promise<QueryResult> {
    const model = this.registry.model(query.model)
    const aggregate = measure.aggregate as Aggregate
    if (measure.filter)
      this.validateMeasureFilters(query.model, measure.filter)

    const dimensionModel = query.dimension?.model ?? query.model
    const timeModel = query.time?.model ?? query.model

    if (query.time && timeModel !== query.model) {
      throw new SemanticError(
        `A report buckets by a date on the model it measures. '${query.time.key}' belongs to '${timeModel}', not '${query.model}'.`,
      )
    }

    const fromBound = query.from !== undefined && query.from !== ''
      ? parseDateBound(query.from, 'from', validTz, false)
      : undefined
    const toBound = query.to !== undefined && query.to !== ''
      ? parseDateBound(query.to, 'to', validTz, true)
      : undefined

    if (fromBound && toBound && fromBound.epochMs > toBound.epochMs) {
      throw new SemanticError(`'from' (${query.from}) cannot be later than 'to' (${query.to}).`)
    }

    const baseTable = this.qTable(model.table)
    const { ensureJoin, renderJoins } = this.createJoinManager(query, baseTable)

    let dimensionTableRef = baseTable
    if (query.dimension && (dimensionModel !== query.model || query.dimension.relation !== undefined)) {
      dimensionTableRef = ensureJoin(dimensionModel, query.dimension.relation, false)
    }

    const grain = query.time ? (query.grain !== undefined ? Registry.grain(query.grain) : 'day') : undefined
    const hasBoth = Boolean(query.time && query.dimension)
    const dstAnchor = fromBound?.isoUtc ?? toBound?.isoUtc

    let groupBy = ''
    let order = ''
    let dimCol: string | undefined
    let timeColForNotNull: string | undefined
    let bucketExpr: string | undefined

    if (hasBoth) {
      const timeInfo = this.registry.timeInfo(query.model, query.time!.key)
      const timeCol = `${baseTable}.${this.q(timeInfo.column)}`
      timeColForNotNull = timeCol
      dimCol = `${dimensionTableRef}.${this.q(this.registry.dimension(dimensionModel, query.dimension!.key))}`
      bucketExpr = this.bucket(timeCol, grain!, validTz, dstAnchor, timeInfo.tz)
      groupBy = ` GROUP BY ${bucketExpr}, ${dimCol}`
      order = ' ORDER BY 1 ASC, 2 ASC'
    }
    else if (query.time) {
      const timeInfo = this.registry.timeInfo(query.model, query.time.key)
      const timeCol = `${baseTable}.${this.q(timeInfo.column)}`
      timeColForNotNull = timeCol
      bucketExpr = this.bucket(timeCol, grain!, validTz, dstAnchor, timeInfo.tz)
      groupBy = ` GROUP BY ${bucketExpr}`
      order = ' ORDER BY 1 ASC'
    }
    else if (query.dimension) {
      dimCol = `${dimensionTableRef}.${this.q(this.registry.dimension(dimensionModel, query.dimension.key))}`
      groupBy = ` GROUP BY ${dimCol}`
      order = this.dimensionOrderSql(query.sort)
    }

    for (const filter of query.filters ?? []) {
      if (filter && typeof filter === 'object') {
        const filterModel = filter.model ?? query.model
        if (filterModel !== query.model || filter.relation !== undefined)
          ensureJoin(filterModel, filter.relation, true)
      }
    }

    const buildParts = (
      mode: 'main' | 'total' | 'series' | 'time_only',
      filterOnly: boolean,
      rangeFrom: ParsedDateBound | undefined,
      rangeTo: ParsedDateBound | undefined,
    ): { select: string, join: string, where: string, values: unknown[] } => {
      const values: unknown[] = []
      const pushValue = (val: unknown): string => {
        if (values.length >= MAX_TOTAL_BINDINGS)
          throw new SemanticError(`A query may bind at most ${MAX_TOTAL_BINDINGS} parameters.`)
        values.push(val)
        return this.dialect === 'postgres' ? `$${values.length}` : '?'
      }

      // SELECT bindings MUST be pushed before JOIN/WHERE bindings so $1..$N and ? stay ordered.
      const valueExpr = this.measureAggregateExpr(measure, query.model, baseTable, pushValue)
      const weightSelect = mode === 'main' && aggregate === 'avg'
        ? `, ${this.measureAvgWeightExpr(measure, query.model, baseTable, pushValue)} AS weight`
        : ''

      let select: string
      if (mode === 'total')
        select = `${valueExpr} AS value`
      else if (mode === 'series')
        select = `${dimCol} AS series, ${valueExpr} AS value`
      else if (mode === 'time_only')
        select = `${bucketExpr} AS bucket, ${valueExpr} AS value`
      else if (hasBoth)
        select = `${bucketExpr} AS bucket, ${dimCol} AS series, ${valueExpr} AS value${weightSelect}`
      else if (query.time)
        select = `${bucketExpr} AS bucket, ${valueExpr} AS value${weightSelect}`
      else if (query.dimension)
        select = `${dimCol} AS bucket, ${valueExpr} AS value${weightSelect}`
      else
        select = `'total' AS bucket, ${valueExpr} AS value${weightSelect}`

      const joinSql = renderJoins(filterOnly, pushValue)
      const { where } = this.buildWhere(query, baseTable, rangeFrom, rangeTo, ensureJoin, pushValue, timeColForNotNull, options)
      return { select, join: joinSql, where, values }
    }

    const mainParts = buildParts('main', false, fromBound, toBound)

    let limit = ''
    let appliedLimit: number | undefined
    if (query.dimension && !query.time) {
      const requested = typeof query.limit === 'number' && Number.isFinite(query.limit) ? Math.floor(query.limit) : DEFAULT_DIMENSION_LIMIT
      appliedLimit = Math.max(1, Math.min(MAX_DIMENSION_LIMIT, requested))
      limit = ` LIMIT ${appliedLimit}`
    }
    else if (query.time) {
      const requested = typeof query.limit === 'number' && Number.isFinite(query.limit) ? Math.floor(query.limit) : MAX_TIME_LIMIT
      appliedLimit = Math.max(1, Math.min(MAX_TIME_LIMIT, requested))
      limit = ` LIMIT ${appliedLimit}`
    }

    const sql = `SELECT ${mainParts.select} FROM ${baseTable}${mainParts.join}${mainParts.where}${groupBy}${order}${limit}`
    const rows = await this.readDb.unsafe(sql, mainParts.values)
    const { result: shaped, hasValidValue } = this.shape(rows, query, aggregate, grain)

    let exactUngroupedTotal: number | undefined
    let exactUngroupedHasValue: boolean | undefined

    const mayBeTruncated = appliedLimit !== undefined
      && (query.dimension || query.time)
      && (query.limit !== undefined || (rows?.length ?? 0) >= appliedLimit)

    if ((aggregate === 'count_distinct' && (query.time || query.dimension)) || mayBeTruncated) {
      const totalParts = buildParts('total', true, fromBound, toBound)
      const totalSql = `SELECT ${totalParts.select} FROM ${baseTable}${totalParts.join}${totalParts.where}`
      const totalRows = await this.readDb.unsafe(totalSql, totalParts.values)
      const rawTotal = totalRows?.[0]?.value
      const numeric = rawTotal === null || rawTotal === undefined ? 0 : Number(rawTotal)
      exactUngroupedTotal = Number.isFinite(numeric) ? numeric : 0
      exactUngroupedHasValue = rawTotal !== null && rawTotal !== undefined && Number.isFinite(numeric)
      shaped.total = exactUngroupedTotal
    }

    // Roll long-tail truncated dimension slices into an `'Other'` bucket when requested.
    if (
      query.otherBucket
      && query.dimension
      && !query.time
      && exactUngroupedTotal !== undefined
      && (aggregate === 'count' || aggregate === 'sum')
      && (rows?.length ?? 0) >= (appliedLimit ?? 0)
    ) {
      const visibleSum = shaped.series.reduce((sum, s) => sum + s.total, 0)
      const remainder = exactUngroupedTotal - visibleSum
      if (remainder > 0) {
        shaped.series.push({
          key: 'Other',
          total: remainder,
          points: [{ t: 'Other', value: remainder }],
        })
      }
    }

    if (aggregate === 'count_distinct' && (query.time || query.dimension)) {
      if (hasBoth && dimCol) {
        const seriesParts = buildParts('series', false, fromBound, toBound)
        const seriesSql = `SELECT ${seriesParts.select} FROM ${baseTable}${seriesParts.join}${seriesParts.where} GROUP BY ${dimCol}`
        const seriesRows = await this.readDb.unsafe(seriesSql, seriesParts.values)
        const exactSeriesTotals = new Map<string, number>()
        for (const row of seriesRows ?? []) {
          const isNull = row.series === null || row.series === undefined
          const key = isNull ? NULL_KEY_PREFIX : String(row.series)
          const n = row.value === null || row.value === undefined ? 0 : Number(row.value)
          exactSeriesTotals.set(key, Number.isFinite(n) ? n : 0)
        }
        for (const series of shaped.series) {
          const internalKey = (series as Series & { __internalKey?: string }).__internalKey ?? series.key
          if (exactSeriesTotals.has(internalKey))
            series.total = exactSeriesTotals.get(internalKey)!
        }
      }
      else if (query.time && !query.dimension && shaped.series[0] && exactUngroupedTotal !== undefined) {
        shaped.series[0].total = exactUngroupedTotal
      }
    }

    for (const series of shaped.series)
      delete (series as Series & { __internalKey?: string }).__internalKey

    applyPostTransforms(shaped.series, query)
    if (query.cumulative && shaped.series.length === 1 && shaped.series[0])
      shaped.total = shaped.series[0].total

    if (measure.unit)
      shaped.unit = measure.unit

    const compareMode = normalizeCompareMode(query.compare)
    if (compareMode && fromBound && toBound && toBound.epochMs > fromBound.epochMs) {
      const shifted = shiftBoundByMode(fromBound, toBound, compareMode)
      if (!shifted) {
        shaped.comparison = { change: null, mode: compareMode }
      }
      else {
        let currentTotal = shaped.total
        let currentHasValue = hasValidValue
        if (exactUngroupedTotal !== undefined) {
          currentTotal = exactUngroupedTotal
          currentHasValue = Boolean(exactUngroupedHasValue)
        }
        else if (query.limit !== undefined && (query.dimension || query.time)) {
          const curParts = buildParts('total', true, fromBound, toBound)
          const curSql = `SELECT ${curParts.select} FROM ${baseTable}${curParts.join}${curParts.where}`
          const curRows = await this.readDb.unsafe(curSql, curParts.values)
          const rawCur = curRows?.[0]?.value
          const numCur = rawCur === null || rawCur === undefined ? Number.NaN : Number(rawCur)
          currentHasValue = rawCur !== null && rawCur !== undefined && Number.isFinite(numCur)
          currentTotal = currentHasValue ? numCur : 0
        }

        const prevParts = buildParts('total', true, shifted.prevFrom, shifted.prevTo)
        const prevSql = `SELECT ${prevParts.select} FROM ${baseTable}${prevParts.join}${prevParts.where}`
        const prevRows = await this.readDb.unsafe(prevSql, prevParts.values)
        const rawPrev = prevRows?.[0]?.value
        const prevHasValue = rawPrev !== null && rawPrev !== undefined && Number.isFinite(Number(rawPrev))
        const prevTotal = prevHasValue ? Number(rawPrev) : 0

        const nonZeroCurrentNeeded = (aggregate === 'avg' || aggregate === 'min' || aggregate === 'max') && !currentHasValue

        // For single-series time charts, also provide an aligned prior-period series for dashed overlays.
        let prevOverlaySeries: Series[] | undefined
        if (query.time && !query.dimension && bucketExpr && shaped.series[0]) {
          const prevSeriesParts = buildParts('time_only', true, shifted.prevFrom, shifted.prevTo)
          const prevSeriesSql = `SELECT ${prevSeriesParts.select} FROM ${baseTable}${prevSeriesParts.join}${prevSeriesParts.where} GROUP BY ${bucketExpr} ORDER BY 1 ASC${limit}`
          const prevSeriesRows = await this.readDb.unsafe(prevSeriesSql, prevSeriesParts.values)
          const prevPoints = (prevSeriesRows ?? []).map((r) => {
            const v = r.value === null || r.value === undefined || !Number.isFinite(Number(r.value)) ? 0 : Number(r.value)
            const t = grain === 'day_of_week' ? formatDayOfWeekBucket(r.bucket) : String(r.bucket)
            return { t, value: v }
          })
          if (prevPoints.length > 0) {
            const aligned = shaped.series[0].points.map((curPt, idx) => ({
              t: curPt.t,
              value: prevPoints[idx]?.value ?? 0,
            }))
            prevOverlaySeries = [{
              key: compareMode === 'yoy' ? 'Previous year' : compareMode === 'mom' ? 'Previous month' : 'Previous period',
              total: prevTotal,
              points: aligned,
            }]
            applyPostTransforms(prevOverlaySeries, query)
          }
        }

        shaped.comparison = {
          change: !prevHasValue || prevTotal === 0 || nonZeroCurrentNeeded
            ? null
            : (currentTotal - prevTotal) / Math.abs(prevTotal),
          previousTotal: prevHasValue ? prevTotal : null,
          mode: compareMode,
          ...(prevOverlaySeries ? { series: prevOverlaySeries } : {}),
        }
      }
    }

    return shaped
  }

  private dimensionOrderSql(sort: SortOrder | undefined): string {
    switch (sort) {
      case 'value_asc':
        return this.dialect === 'postgres' ? ' ORDER BY 2 ASC NULLS LAST, 1 ASC' : ' ORDER BY 2 ASC, 1 ASC'
      case 'label_asc':
        return this.dialect === 'postgres' ? ' ORDER BY 1 ASC NULLS LAST' : ' ORDER BY 1 ASC'
      case 'label_desc':
        return this.dialect === 'postgres' ? ' ORDER BY 1 DESC NULLS LAST' : ' ORDER BY 1 DESC'
      default:
        return this.dialect === 'postgres' ? ' ORDER BY 2 DESC NULLS LAST, 1 ASC' : ' ORDER BY 2 DESC, 1 ASC'
    }
  }

  private sortDimensionSeries(series: Series[], sort: SortOrder | undefined): Series[] {
    const copy = [...series]
    switch (sort) {
      case 'value_asc':
        return copy.sort((a, b) => a.total - b.total || a.key.localeCompare(b.key))
      case 'label_asc':
        return copy.sort((a, b) => a.key.localeCompare(b.key))
      case 'label_desc':
        return copy.sort((a, b) => b.key.localeCompare(a.key))
      default:
        return copy.sort((a, b) => b.total - a.total || a.key.localeCompare(b.key))
    }
  }

  private validateMeasureFilters(modelKey: string, filters: BlockFilter[]): void {
    const model = this.registry.model(modelKey)
    for (const f of filters) {
      if (!f || typeof f !== 'object' || typeof f.op !== 'string' || !Object.hasOwn(OPERATORS, f.op))
        throw new SemanticError(`Measure filter has unknown operator '${String(f?.op)}'.`)
      if (f.model && f.model !== modelKey)
        throw new SemanticError(`Measure filter '${f.key}' must target the measure's own model '${modelKey}'.`)
      if (!Object.hasOwn(model.dimensions, f.key) && !Object.hasOwn(model.time, f.key))
        this.registry.dimension(modelKey, f.key)
    }
  }

  private compileFilterPredicate(
    filter: BlockFilter,
    modelKey: string,
    tableRef: string,
    pushValue: (val: unknown) => string,
  ): string {
    const modelDesc = this.registry.model(modelKey)
    const isTimeFilter = !Object.hasOwn(modelDesc.dimensions, filter.key) && Object.hasOwn(modelDesc.time, filter.key)
    const colName = isTimeFilter
      ? this.registry.time(modelKey, filter.key)
      : this.registry.dimension(modelKey, filter.key)
    const col = `${tableRef}.${this.q(colName)}`

    const normalizeFilterVal = (rawVal: string | number | boolean): string | number | boolean => {
      if (!isTimeFilter || typeof rawVal !== 'string')
        return rawVal
      const parsed = Date.parse(rawVal)
      if (Number.isNaN(parsed))
        return rawVal
      const dt = new Date(parsed)
      return this.dialect === 'mysql' ? formatMysqlUtc(dt) : formatUtcIso(dt)
    }

    if (filter.op === 'in' || filter.op === 'not_in') {
      if (!Array.isArray(filter.value) || filter.value.length === 0)
        throw new SemanticError(`Filter '${filter.key}' with operator '${filter.op}' requires a non-empty array of values.`)
      if (filter.value.length > MAX_IN_VALUES)
        throw new SemanticError(`Filter '${filter.key}' accepts at most ${MAX_IN_VALUES} values.`)
      const placeholders: string[] = []
      for (const item of filter.value) {
        if (!isScalarFilterValue(item))
          throw new SemanticError(`Filter '${filter.key}' values must be strings, numbers, or booleans.`)
        placeholders.push(pushValue(normalizeFilterVal(item)))
      }
      const list = `(${placeholders.join(', ')})`
      return filter.op === 'not_in'
        ? `(${col} NOT IN ${list} OR ${col} IS NULL)`
        : `${col} IN ${list}`
    }

    if (filter.value === null || filter.value === undefined) {
      if (filter.op === '=')
        return `${col} IS NULL`
      if (filter.op === '!=')
        return `${col} IS NOT NULL`
      throw new SemanticError(`Filter '${filter.key}' with operator '${filter.op}' requires a non-null value.`)
    }

    if (!isScalarFilterValue(filter.value))
      throw new SemanticError(`Filter '${filter.key}' value must be a string, number, or boolean.`)

    if (filter.op === 'contains' || filter.op === 'starts_with') {
      const escaped = escapeLike(String(filter.value))
      const pattern = filter.op === 'contains' ? `%${escaped}%` : `${escaped}%`
      const p = pushValue(pattern)
      if (this.dialect === 'postgres')
        return `CAST(${col} AS TEXT) ILIKE ${p} ESCAPE '!'`
      if (this.dialect === 'mysql')
        return `LOWER(CAST(${col} AS CHAR)) LIKE LOWER(${p}) ESCAPE '!'`
      return `LOWER(CAST(${col} AS TEXT)) LIKE LOWER(${p}) ESCAPE '!'`
    }

    const op = OPERATORS[filter.op]!
    const p = pushValue(normalizeFilterVal(filter.value))
    if (filter.op === '!=')
      return `(${col} ${op} ${p} OR ${col} IS NULL)`
    if (filter.op === 'like' && this.dialect === 'postgres')
      return `CAST(${col} AS TEXT) LIKE ${p}`
    if (isTimeFilter && this.dialect === 'sqlite' && typeof filter.value === 'string' && !Number.isNaN(Date.parse(filter.value)))
      return `datetime(${col}) ${op} datetime(${p})`
    return `${col} ${op} ${p}`
  }

  private measureAggregateExpr(
    measure: MeasureDescription,
    modelKey: string,
    baseTable: string,
    pushValue: (val: unknown) => string,
  ): string {
    const aggregate = measure.aggregate as Aggregate
    const conds = measure.filter && measure.filter.length > 0
      ? measure.filter.map(f => this.compileFilterPredicate(f, modelKey, baseTable, pushValue)).join(' AND ')
      : null

    if (!conds)
      return this.aggregateExpr(aggregate, baseTable, measure.column)

    if (aggregate === 'count')
      return `COUNT(CASE WHEN ${conds} THEN 1 END)`
    if (aggregate === 'count_distinct')
      return `COUNT(DISTINCT CASE WHEN ${conds} THEN ${baseTable}.${this.q(measure.column!)} END)`
    return `${aggregate.toUpperCase()}(CASE WHEN ${conds} THEN ${baseTable}.${this.q(measure.column!)} END)`
  }

  private measureAvgWeightExpr(
    measure: MeasureDescription,
    modelKey: string,
    baseTable: string,
    pushValue: (val: unknown) => string,
  ): string {
    const col = `${baseTable}.${this.q(measure.column!)}`
    if (!measure.filter || measure.filter.length === 0)
      return `COUNT(${col})`
    const conds = measure.filter.map(f => this.compileFilterPredicate(f, modelKey, baseTable, pushValue)).join(' AND ')
    return `COUNT(CASE WHEN ${conds} THEN ${col} END)`
  }

  private aggregateExpr(aggregate: Aggregate, baseTable: string, column?: string): string {
    if (aggregate === 'count')
      return 'COUNT(*)'
    if (aggregate === 'count_distinct')
      return `COUNT(DISTINCT ${baseTable}.${this.q(column!)})`
    return `${aggregate.toUpperCase()}(${baseTable}.${this.q(column!)})`
  }

  private applyScopePredicates(
    scope: ScopeMap | undefined,
    baseTable: string,
    wheres: string[],
    pushValue: (val: unknown) => string,
  ): void {
    if (!scope)
      return
    for (const [column, value] of Object.entries(scope)) {
      if (!COLUMN_IDENTIFIER_RE.test(column))
        throw new SemanticError(`Scope column '${column}' is not a valid column identifier.`)
      const col = `${baseTable}.${this.q(column)}`
      if (Array.isArray(value)) {
        if (value.length === 0) {
          wheres.push('1 = 0')
          continue
        }
        const placeholders: string[] = []
        for (const item of value) {
          if (item === null || !isScalarFilterValue(item))
            throw new SemanticError(`Scope '${column}' array values must be strings, numbers, or booleans.`)
          placeholders.push(pushValue(item))
        }
        wheres.push(`${col} IN (${placeholders.join(', ')})`)
      }
      else if (value === null) {
        wheres.push(`${col} IS NULL`)
      }
      else if (isScalarFilterValue(value)) {
        wheres.push(`${col} = ${pushValue(value)}`)
      }
      else {
        throw new SemanticError(`Scope '${column}' value must be a string, finite number, boolean, null, or array.`)
      }
    }
  }

  private buildWhere(
    query: BlockQuery,
    baseTable: string,
    fromBound: ParsedDateBound | undefined,
    toBound: ParsedDateBound | undefined,
    ensureJoin: (targetModel: string, relationName: string | undefined, usedByFilter: boolean) => string,
    pushValue: (val: unknown) => string,
    timeColForNotNull?: string,
    options: RunOptions = {},
    buildExtra?: (pushValue: (val: unknown) => string) => string[],
  ): { where: string } {
    const model = this.registry.model(query.model)
    const wheres: string[] = []

    if (model.softDeleteColumn)
      wheres.push(`${baseTable}.${this.q(model.softDeleteColumn)} IS NULL`)

    if (model.where) {
      for (const [column, value] of Object.entries(model.where)) {
        const col = `${baseTable}.${this.q(column)}`
        if (value === null)
          wheres.push(`${col} IS NULL`)
        else
          wheres.push(`${col} = ${pushValue(value)}`)
      }
    }

    // Per-viewer model scope callback + explicit caller tenant scope (non-overridable).
    if (model.scope && options.viewer !== undefined)
      this.applyScopePredicates(model.scope(options.viewer), baseTable, wheres, pushValue)
    this.applyScopePredicates(options.scope, baseTable, wheres, pushValue)

    if (timeColForNotNull)
      wheres.push(`${timeColForNotNull} IS NOT NULL`)

    if (fromBound) {
      const col = `${baseTable}.${this.q(this.timeColumn(query))}`
      const bound = this.dialect === 'mysql' ? fromBound.mysqlUtc : fromBound.isoUtc
      const p = pushValue(bound)
      wheres.push(this.dialect === 'sqlite' ? `datetime(${col}) >= datetime(${p})` : `${col} >= ${p}`)
    }

    if (toBound) {
      const col = `${baseTable}.${this.q(this.timeColumn(query))}`
      const bound = this.dialect === 'mysql' ? toBound.mysqlUtc : toBound.isoUtc
      const p = pushValue(bound)
      wheres.push(this.dialect === 'sqlite' ? `datetime(${col}) < datetime(${p})` : `${col} < ${p}`)
    }

    const filters = query.filters ?? []
    if (filters.length > MAX_FILTERS)
      throw new SemanticError(`A query may carry at most ${MAX_FILTERS} filters.`)

    for (const filter of filters) {
      if (!filter || typeof filter !== 'object' || typeof filter.op !== 'string' || !Object.hasOwn(OPERATORS, filter.op))
        throw new SemanticError(`'${String(filter?.op)}' is not a filter operator. Use one of: ${Object.keys(OPERATORS).join(', ')}.`)

      const filterModel = filter.model ?? query.model
      const filterTableRef = filterModel !== query.model || filter.relation !== undefined
        ? ensureJoin(filterModel, filter.relation, true)
        : baseTable
      wheres.push(this.compileFilterPredicate(filter, filterModel, filterTableRef, pushValue))
    }

    if (buildExtra) {
      for (const extra of buildExtra(pushValue))
        wheres.push(extra)
    }

    return {
      where: wheres.length ? ` WHERE ${wheres.join(' AND ')}` : '',
    }
  }

  private q(identifier: string): string {
    if (!COLUMN_IDENTIFIER_RE.test(identifier))
      throw new SemanticError(`'${identifier}' is not a usable identifier.`)

    return this.dialect === 'mysql' ? `\`${identifier}\`` : `"${identifier}"`
  }

  private qTable(identifier: string): string {
    const parts = identifier.split('.')
    if (parts.length > 2 || parts.some(part => !COLUMN_IDENTIFIER_RE.test(part)))
      throw new SemanticError(`'${identifier}' is not a usable table identifier.`)
    return parts.map(part => this.q(part)).join('.')
  }

  private timeColumn(query: BlockQuery): string {
    if (query.time)
      return this.registry.time(query.model, query.time.key)

    const model = this.registry.model(query.model)
    const firstKey = Object.keys(model.time)[0]

    if (!firstKey)
      throw new SemanticError(`'${query.model}' has no time column, so it cannot be filtered by a date range.`)

    return this.registry.time(query.model, firstKey)
  }

  /**
   * A date column, truncated to a grain, in the reader's timezone.
   */
  private bucket(column: string, grain: Grain, timezone: string, anchor?: string, isTimestamptz = false): string {
    const validTz = validTimezone(timezone)

    if (this.dialect === 'postgres') {
      const local = isTimestamptz
        ? `(${column} AT TIME ZONE ${literal(validTz)})`
        : `((${column} AT TIME ZONE 'UTC') AT TIME ZONE ${literal(validTz)})`
      if (grain === 'day_of_week')
        return `CAST(EXTRACT(ISODOW FROM ${local}) AS INTEGER)`
      if (grain === 'hour_of_day')
        return `to_char(${local}, 'HH24":00"')`
      if (grain === 'quarter')
        return `to_char(date_trunc('quarter', ${local}), 'YYYY-"Q"Q')`
      if (grain === 'year')
        return `to_char(date_trunc('year', ${local}), 'YYYY')`
      return `to_char(date_trunc(${literal(grain)}, ${local}), ${literal(FORMATS[grain].postgres)})`
    }

    if (this.dialect === 'mysql') {
      const minutes = offsetMinutes(validTz, anchor)
      const local = minutes === 0 ? column : `DATE_ADD(${column}, INTERVAL ${minutes} MINUTE)`
      if (grain === 'week')
        return `DATE_FORMAT(DATE_SUB(${local}, INTERVAL WEEKDAY(${local}) DAY), '%Y-%m-%dT00:00:00Z')`
      if (grain === 'quarter')
        return `CONCAT(YEAR(${local}), '-Q', QUARTER(${local}))`
      if (grain === 'year')
        return `DATE_FORMAT(${local}, '%Y')`
      if (grain === 'day_of_week')
        return `(WEEKDAY(${local}) + 1)`
      if (grain === 'hour_of_day')
        return `DATE_FORMAT(${local}, '%H:00')`
      return `DATE_FORMAT(${local}, ${literal(FORMATS[grain].mysql)})`
    }

    const local = `datetime(${column}, ${literal(sqliteShift(validTz, anchor))})`
    if (grain === 'week')
      return `strftime('%Y-%m-%dT00:00:00Z', ${local}, '-' || ((CAST(strftime('%w', ${local}) AS INTEGER) + 6) % 7) || ' days')`
    if (grain === 'quarter')
      return `strftime('%Y', ${local}) || '-Q' || ((CAST(strftime('%m', ${local}) AS INTEGER) - 1) / 3 + 1)`
    if (grain === 'year')
      return `strftime('%Y', ${local})`
    if (grain === 'day_of_week')
      return `(((CAST(strftime('%w', ${local}) AS INTEGER) + 6) % 7) + 1)`
    if (grain === 'hour_of_day')
      return `strftime('%H:00', ${local})`
    return `strftime(${literal(FORMATS[grain].sqlite)}, ${local})`
  }

  private shape(
    rows: any[],
    query: BlockQuery,
    aggregate: Aggregate,
    grain?: Grain,
  ): { result: QueryResult, hasValidValue: boolean } {
    interface RowItem {
      t: string
      internalT: string
      sortOrder: number
      value: number
      hasValue: boolean
      weight: number
    }

    const computeTotal = (items: RowItem[]): number => {
      const valid = items.filter(item => item.hasValue)
      if (valid.length === 0)
        return 0
      if (aggregate === 'min') {
        let min = valid[0]!.value
        for (let i = 1; i < valid.length; i++) {
          if (valid[i]!.value < min)
            min = valid[i]!.value
        }
        return min
      }
      if (aggregate === 'max') {
        let max = valid[0]!.value
        for (let i = 1; i < valid.length; i++) {
          if (valid[i]!.value > max)
            max = valid[i]!.value
        }
        return max
      }
      if (aggregate === 'avg') {
        let totalWeight = 0
        let weightedSum = 0
        for (const item of valid) {
          if (item.weight > 0) {
            totalWeight += item.weight
            weightedSum += item.value * item.weight
          }
        }
        return totalWeight <= 0 ? 0 : weightedSum / totalWeight
      }
      let sum = 0
      for (const item of valid)
        sum += item.value
      return sum
    }

    const toRowItem = (row: any): RowItem => {
      const hasRaw = row.value !== null && row.value !== undefined
      const numeric = hasRaw ? Number(row.value) : Number.NaN
      const isFiniteVal = hasRaw && Number.isFinite(numeric)
      const weightRaw = row.weight === null || row.weight === undefined ? 1 : Number(row.weight)
      const weight = Number.isFinite(weightRaw) ? weightRaw : 1
      const hasValue = aggregate === 'avg' ? (isFiniteVal && weight > 0) : isFiniteVal
      const isNullBucket = row.bucket === null || row.bucket === undefined
      const isDow = grain === 'day_of_week' && !isNullBucket
      const label = isNullBucket
        ? '(none)'
        : isDow
          ? formatDayOfWeekBucket(row.bucket)
          : String(row.bucket)
      return {
        t: label,
        internalT: isNullBucket ? NULL_KEY_PREFIX : label,
        sortOrder: isDow ? Number(row.bucket) : 0,
        value: hasValue ? numeric : 0,
        hasValue,
        weight,
      }
    }

    if (query.time && query.dimension) {
      const bySeries = new Map<string, { label: string, items: RowItem[] }>()
      const bucketMap = new Map<string, { label: string, sortOrder: number }>()
      const all: RowItem[] = []

      for (const row of rows) {
        const isNullSeries = row.series === null || row.series === undefined
        const internalKey = isNullSeries ? NULL_KEY_PREFIX : String(row.series)
        const label = isNullSeries ? '(none)' : String(row.series)
        const item = toRowItem(row)
        bucketMap.set(item.internalT, { label: item.t, sortOrder: item.sortOrder })
        all.push(item)
        const entry = bySeries.get(internalKey)
        if (entry)
          entry.items.push(item)
        else bySeries.set(internalKey, { label, items: [item] })
      }

      const unionEntries = [...bucketMap.entries()].sort((a, b) =>
        grain === 'day_of_week'
          ? a[1].sortOrder - b[1].sortOrder
          : a[1].label.localeCompare(b[1].label),
      )
      const series: Series[] = [...bySeries.entries()].map(([internalKey, { label, items }]) => {
        const byBucket = new Map(items.map(item => [item.internalT, item.value]))
        const entry: Series & { __internalKey?: string } = {
          key: label,
          total: computeTotal(items),
          points: unionEntries.map(([bKey, bMeta]) => ({ t: bMeta.label, value: byBucket.get(bKey) ?? 0 })),
          __internalKey: internalKey,
        }
        return entry
      })

      return {
        result: { series, total: computeTotal(all), grain, comparison: null },
        hasValidValue: all.some(item => item.hasValue),
      }
    }

    const rawPoints = rows.map(toRowItem)
    const total = computeTotal(rawPoints)
    const points = rawPoints.map(({ t, value }) => ({ t, value }))

    const series: Series[] = query.dimension && !query.time
      ? points.map(point => ({ key: point.t, total: point.value, points: [point] }))
      : [{ key: query.measure, total, points }]

    return {
      result: {
        series,
        total,
        grain,
        comparison: null,
      },
      hasValidValue: rawPoints.some(item => item.hasValue),
    }
  }
}

function literal(value: string): string {
  return `'${value.replace(/'/g, '\'\'')}'`
}

function escapeLike(value: string): string {
  return value.replace(/[!%_]/g, char => `!${char}`)
}

const OPERATORS: Record<string, string> = {
  '=': '=',
  '!=': '!=',
  '>': '>',
  '>=': '>=',
  '<': '<',
  '<=': '<=',
  'like': 'LIKE',
  'contains': 'LIKE',
  'starts_with': 'LIKE',
  'in': 'IN',
  'not_in': 'NOT IN',
}

const FORMATS: Record<Grain, { sqlite: string, mysql: string, postgres: string }> = {
  hour: { sqlite: '%Y-%m-%dT%H:00:00Z', mysql: '%Y-%m-%dT%H:00:00Z', postgres: 'YYYY-MM-DD"T"HH24:00:00"Z"' },
  day: { sqlite: '%Y-%m-%dT00:00:00Z', mysql: '%Y-%m-%dT00:00:00Z', postgres: 'YYYY-MM-DD"T"00:00:00"Z"' },
  week: { sqlite: '%Y-%m-%dT00:00:00Z', mysql: '%Y-%m-%dT00:00:00Z', postgres: 'YYYY-MM-DD"T"00:00:00"Z"' },
  month: { sqlite: '%Y-%m-01T00:00:00Z', mysql: '%Y-%m-01T00:00:00Z', postgres: 'YYYY-MM-01"T"00:00:00"Z"' },
  quarter: { sqlite: '%Y', mysql: '%Y', postgres: 'YYYY-"Q"Q' },
  year: { sqlite: '%Y', mysql: '%Y', postgres: 'YYYY' },
  day_of_week: { sqlite: '%w', mysql: '%w', postgres: 'ID' },
  hour_of_day: { sqlite: '%H:00', mysql: '%H:00', postgres: 'HH24":00"' },
}

function validTimezone(timezone: string): string {
  if (!timezone || timezone === 'UTC')
    return 'UTC'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date(0))
    return timezone
  }
  catch {
    return 'UTC'
  }
}

function sqliteShift(timezone: string, anchor?: string): string {
  const minutes = offsetMinutes(timezone, anchor)
  return `${minutes >= 0 ? '+' : '-'}${Math.abs(minutes)} minutes`
}

function offsetMinutes(timezone: string, anchor?: string): number {
  if (timezone === 'UTC')
    return 0

  try {
    const parsed = anchor ? new Date(anchor) : new Date()
    const at = Number.isNaN(parsed.getTime()) ? new Date() : parsed
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
    const parts = Object.fromEntries(formatter.formatToParts(at).map(part => [part.type, part.value]))
    const asUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour) % 24,
      Number(parts.minute),
      Number(parts.second),
    )
    const utcAligned = Math.floor(at.getTime() / 1000) * 1000
    return Math.round((asUtc - utcAligned) / 60000)
  }
  catch {
    return 0
  }
}
