import type { Aggregate, BlockQuery, Dialect, Grain, QueryResult, Series } from './types'
import { Registry, SemanticError } from './semantic'

/**
 * A block's configuration, turned into one query and one answer.
 *
 * Everything reaching SQL comes from the registry rather than from the request:
 * a measure resolves to a described aggregate and column, a dimension to a
 * described column, a grain to one of four constants. The request supplies
 * keys; the registry supplies identifiers.
 */
export interface Db {
  unsafe: (query: string, values?: unknown[]) => Promise<any[]>
}

const MAX_FILTERS = 50
const MAX_IN_VALUES = 500
const MAX_TOTAL_BINDINGS = 900
const DEFAULT_DIMENSION_LIMIT = 500
const MAX_DIMENSION_LIMIT = 500
const MAX_TIME_LIMIT = 10_000

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,6}))?)?(?:(Z)|([+-])(\d{2}):?(\d{2}))?)?$/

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

  // Verify calendar validity (rejects e.g. 2026-02-30).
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
    // Date-only bounds (`YYYY-MM-DD`) denote calendar days in the reader's timezone.
    // `to` advances by one calendar day so `< to` includes the entire end date.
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

const NULL_KEY_PREFIX = '\u0000__null__'

export class Compiler {
  constructor(
    private readonly registry: Registry,
    private readonly db: Db,
    private readonly dialect: Dialect = 'sqlite',
  ) {}

  hasTimeColumn(modelKey: string): boolean {
    return this.registry.hasTime(modelKey)
  }

  async run(query: BlockQuery, timezone = 'UTC'): Promise<QueryResult> {
    const validTz = validTimezone(timezone)
    const model = this.registry.model(query.model)
    const measure = this.registry.measure(query.model, query.measure)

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

    // Track joins by (targetModel, resolvedRelationName) so dimension + filter
    // referencing the same relation share one join and one alias.
    interface ResolvedJoin {
      ref: string
      usedByFilter: boolean
      buildClause: (pushValue: (val: unknown) => string) => string
    }
    const resolvedJoins = new Map<string, ResolvedJoin>()

    const ensureJoin = (targetModel: string, relationName: string | undefined, usedByFilter: boolean): string => {
      const relation = this.registry.relation(query.model, targetModel, relationName)

      // Crossing a one-to-many join multiplies base rows, inflating sum/avg/min/max
      // AND COUNT(*). Refuse every measure when `fansOut` is true.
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

    let dimensionTableRef = baseTable
    if (query.dimension && (dimensionModel !== query.model || query.dimension.relation !== undefined)) {
      dimensionTableRef = ensureJoin(dimensionModel, query.dimension.relation, false)
    }

    const valueExpr = this.aggregateExpr(measure.aggregate, baseTable, measure.column)
    const weightSelect = measure.aggregate === 'avg' ? `, COUNT(${baseTable}.${this.q(measure.column!)}) AS weight` : ''

    const grain = query.time ? (query.grain !== undefined ? Registry.grain(query.grain) : 'day') : undefined
    const hasBoth = Boolean(query.time && query.dimension)
    const dstAnchor = fromBound?.isoUtc ?? toBound?.isoUtc

    let selectCols = `'total' AS bucket, ${valueExpr} AS value${weightSelect}`
    let groupBy = ''
    let order = ''
    let dimCol: string | undefined
    let timeColForNotNull: string | undefined

    if (hasBoth) {
      const timeInfo = this.registry.timeInfo(query.model, query.time!.key)
      const timeCol = `${baseTable}.${this.q(timeInfo.column)}`
      timeColForNotNull = timeCol
      dimCol = `${dimensionTableRef}.${this.q(this.registry.dimension(dimensionModel, query.dimension!.key))}`
      const bucketExpr = this.bucket(timeCol, grain!, validTz, dstAnchor, timeInfo.tz)
      selectCols = `${bucketExpr} AS bucket, ${dimCol} AS series, ${valueExpr} AS value${weightSelect}`
      groupBy = ` GROUP BY ${bucketExpr}, ${dimCol}`
      order = ' ORDER BY 1 ASC, 2 ASC'
    }
    else if (query.time) {
      const timeInfo = this.registry.timeInfo(query.model, query.time.key)
      const timeCol = `${baseTable}.${this.q(timeInfo.column)}`
      timeColForNotNull = timeCol
      const bucketExpr = this.bucket(timeCol, grain!, validTz, dstAnchor, timeInfo.tz)
      selectCols = `${bucketExpr} AS bucket, ${valueExpr} AS value${weightSelect}`
      groupBy = ` GROUP BY ${bucketExpr}`
      order = ' ORDER BY 1 ASC'
    }
    else if (query.dimension) {
      dimCol = `${dimensionTableRef}.${this.q(this.registry.dimension(dimensionModel, query.dimension.key))}`
      selectCols = `${dimCol} AS bucket, ${valueExpr} AS value${weightSelect}`
      groupBy = ` GROUP BY ${dimCol}`
      order = this.dialect === 'postgres' ? ' ORDER BY 2 DESC NULLS LAST, 1 ASC' : ' ORDER BY 2 DESC, 1 ASC'
    }

    // Pre-register any filter joins before emitting parameterized SQL so JOIN
    // scope parameters precede WHERE parameters in exact SQL order.
    for (const filter of query.filters ?? []) {
      if (filter && typeof filter === 'object') {
        const filterModel = filter.model ?? query.model
        if (filterModel !== query.model || filter.relation !== undefined)
          ensureJoin(filterModel, filter.relation, true)
      }
    }

    const buildQueryParts = (
      filterOnly: boolean,
      rangeFrom: ParsedDateBound | undefined,
      rangeTo: ParsedDateBound | undefined,
    ): { join: string, where: string, values: unknown[] } => {
      const values: unknown[] = []
      const pushValue = (val: unknown): string => {
        if (values.length >= MAX_TOTAL_BINDINGS)
          throw new SemanticError(`A query may bind at most ${MAX_TOTAL_BINDINGS} parameters.`)
        values.push(val)
        return this.dialect === 'postgres' ? `$${values.length}` : '?'
      }
      const joinSql = renderJoins(filterOnly, pushValue)
      const { where } = this.buildWhere(query, baseTable, rangeFrom, rangeTo, ensureJoin, pushValue, timeColForNotNull)
      return { join: joinSql, where, values }
    }

    const mainParts = buildQueryParts(false, fromBound, toBound)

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

    const sql = `SELECT ${selectCols} FROM ${baseTable}${mainParts.join}${mainParts.where}${groupBy}${order}${limit}`
    const rows = await this.db.unsafe(sql, mainParts.values)
    const { result: shaped, hasValidValue } = this.shape(rows, query, measure.aggregate, grain)

    let exactUngroupedTotal: number | undefined
    let exactUngroupedHasValue: boolean | undefined

    const mayBeTruncated = appliedLimit !== undefined
      && (query.dimension || query.time)
      && (query.limit !== undefined || (rows?.length ?? 0) >= appliedLimit)

    // Compute the exact ungrouped overall total when:
    // 1. `count_distinct` is grouped (distinct counts are not additive across buckets), OR
    // 2. LIMIT may have truncated grouped rows (so headline total and compare deltas
    //    always reflect the full filtered dataset and stay consistent with each other).
    if ((measure.aggregate === 'count_distinct' && (query.time || query.dimension)) || mayBeTruncated) {
      const filterParts = buildQueryParts(true, fromBound, toBound)
      const totalSql = `SELECT ${valueExpr} AS value FROM ${baseTable}${filterParts.join}${filterParts.where}`
      const totalRows = await this.db.unsafe(totalSql, filterParts.values)
      const rawTotal = totalRows?.[0]?.value
      const numeric = rawTotal === null || rawTotal === undefined ? 0 : Number(rawTotal)
      exactUngroupedTotal = Number.isFinite(numeric) ? numeric : 0
      exactUngroupedHasValue = rawTotal !== null && rawTotal !== undefined && Number.isFinite(numeric)
      shaped.total = exactUngroupedTotal
    }

    // Exact per-series totals for grouped count_distinct queries.
    if (measure.aggregate === 'count_distinct' && (query.time || query.dimension)) {
      if (hasBoth && dimCol) {
        const seriesSql = `SELECT ${dimCol} AS series, ${valueExpr} AS value FROM ${baseTable}${mainParts.join}${mainParts.where} GROUP BY ${dimCol}`
        const seriesRows = await this.db.unsafe(seriesSql, mainParts.values)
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

    // Strip internal grouping keys before returning public QueryResult.
    for (const series of shaped.series)
      delete (series as Series & { __internalKey?: string }).__internalKey

    if (measure.unit)
      shaped.unit = measure.unit

    if (query.compare && fromBound && toBound && toBound.epochMs > fromBound.epochMs) {
      const spanMs = toBound.epochMs - fromBound.epochMs
      const prevFromMs = fromBound.epochMs - spanMs
      const prevFrom = new Date(prevFromMs)
      const prevYear = prevFrom.getUTCFullYear()

      if (Number.isNaN(prevFromMs) || prevYear < 1 || prevYear > 9999) {
        shaped.comparison = { change: null }
      }
      else {
        // When `limit` truncates grouped rows, compare ungrouped current total
        // against ungrouped previous total so both sides cover the full period.
        let currentTotal = shaped.total
        let currentHasValue = hasValidValue
        if (exactUngroupedTotal !== undefined) {
          currentTotal = exactUngroupedTotal
          currentHasValue = Boolean(exactUngroupedHasValue)
        }
        else if (query.limit !== undefined && (query.dimension || query.time)) {
          const curParts = buildQueryParts(true, fromBound, toBound)
          const curSql = `SELECT ${valueExpr} AS value FROM ${baseTable}${curParts.join}${curParts.where}`
          const curRows = await this.db.unsafe(curSql, curParts.values)
          const rawCur = curRows?.[0]?.value
          const numCur = rawCur === null || rawCur === undefined ? Number.NaN : Number(rawCur)
          currentHasValue = rawCur !== null && rawCur !== undefined && Number.isFinite(numCur)
          currentTotal = currentHasValue ? numCur : 0
        }

        const prevFromBound: ParsedDateBound = {
          epochMs: prevFromMs,
          isoUtc: formatUtcIso(prevFrom),
          mysqlUtc: formatMysqlUtc(prevFrom),
        }
        const prevParts = buildQueryParts(true, prevFromBound, fromBound)
        const prevSql = `SELECT ${valueExpr} AS value FROM ${baseTable}${prevParts.join}${prevParts.where}`
        const prevRows = await this.db.unsafe(prevSql, prevParts.values)
        const rawPrev = prevRows?.[0]?.value
        const prevHasValue = rawPrev !== null && rawPrev !== undefined && Number.isFinite(Number(rawPrev))
        const prevTotal = prevHasValue ? Number(rawPrev) : 0

        const nonZeroCurrentNeeded = (measure.aggregate === 'avg' || measure.aggregate === 'min' || measure.aggregate === 'max') && !currentHasValue
        shaped.comparison = {
          change: !prevHasValue || prevTotal === 0 || nonZeroCurrentNeeded
            ? null
            : (currentTotal - prevTotal) / Math.abs(prevTotal),
        }
      }
    }

    return shaped
  }

  private aggregateExpr(aggregate: Aggregate, baseTable: string, column?: string): string {
    if (aggregate === 'count')
      return 'COUNT(*)'
    if (aggregate === 'count_distinct')
      return `COUNT(DISTINCT ${baseTable}.${this.q(column!)})`
    return `${aggregate.toUpperCase()}(${baseTable}.${this.q(column!)})`
  }

  private buildWhere(
    query: BlockQuery,
    baseTable: string,
    fromBound: ParsedDateBound | undefined,
    toBound: ParsedDateBound | undefined,
    ensureJoin: (targetModel: string, relationName: string | undefined, usedByFilter: boolean) => string,
    pushValue: (val: unknown) => string,
    timeColForNotNull?: string,
  ): { where: string } {
    const model = this.registry.model(query.model)
    const wheres: string[] = []

    // Apply model-level default scope predicates (`where` and `softDeleteColumn`).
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
      const modelDesc = this.registry.model(filterModel)
      const isTimeFilter = !Object.hasOwn(modelDesc.dimensions, filter.key) && Object.hasOwn(modelDesc.time, filter.key)
      const colName = isTimeFilter
        ? this.registry.time(filterModel, filter.key)
        : this.registry.dimension(filterModel, filter.key)
      const col = `${filterTableRef}.${this.q(colName)}`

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
        if (filter.op === 'not_in')
          wheres.push(`(${col} NOT IN ${list} OR ${col} IS NULL)`)
        else
          wheres.push(`${col} IN ${list}`)
        continue
      }

      if (filter.value === null || filter.value === undefined) {
        if (filter.op === '=') {
          wheres.push(`${col} IS NULL`)
          continue
        }
        if (filter.op === '!=') {
          wheres.push(`${col} IS NOT NULL`)
          continue
        }
        throw new SemanticError(`Filter '${filter.key}' with operator '${filter.op}' requires a non-null value.`)
      }

      if (!isScalarFilterValue(filter.value))
        throw new SemanticError(`Filter '${filter.key}' value must be a string, number, or boolean.`)

      if (filter.op === 'contains' || filter.op === 'starts_with') {
        const escaped = escapeLike(String(filter.value))
        const pattern = filter.op === 'contains' ? `%${escaped}%` : `${escaped}%`
        const p = pushValue(pattern)
        if (this.dialect === 'postgres')
          wheres.push(`CAST(${col} AS TEXT) ILIKE ${p} ESCAPE '!'`)
        else if (this.dialect === 'mysql')
          wheres.push(`LOWER(CAST(${col} AS CHAR)) LIKE LOWER(${p}) ESCAPE '!'`)
        else
          wheres.push(`LOWER(CAST(${col} AS TEXT)) LIKE LOWER(${p}) ESCAPE '!'`)
        continue
      }

      const op = OPERATORS[filter.op]!
      const p = pushValue(normalizeFilterVal(filter.value))
      if (filter.op === '!=')
        wheres.push(`(${col} ${op} ${p} OR ${col} IS NULL)`)
      else if (filter.op === 'like' && this.dialect === 'postgres')
        wheres.push(`CAST(${col} AS TEXT) LIKE ${p}`)
      else if (isTimeFilter && this.dialect === 'sqlite' && typeof filter.value === 'string' && !Number.isNaN(Date.parse(filter.value)))
        wheres.push(`datetime(${col}) ${op} datetime(${p})`)
      else
        wheres.push(`${col} ${op} ${p}`)
    }

    return {
      where: wheres.length ? ` WHERE ${wheres.join(' AND ')}` : '',
    }
  }

  /** Quote a single-segment column/alias identifier using the active SQL dialect. */
  private q(identifier: string): string {
    if (!/^[A-Za-z_][\w$]*$/.test(identifier))
      throw new SemanticError(`'${identifier}' is not a usable identifier.`)

    return this.dialect === 'mysql' ? `\`${identifier}\`` : `"${identifier}"`
  }

  /** Quote a table identifier, optionally schema-qualified (`schema.table`). */
  private qTable(identifier: string): string {
    const parts = identifier.split('.')
    if (parts.length > 2 || parts.some(part => !/^[A-Za-z_][\w$]*$/.test(part)))
      throw new SemanticError(`'${identifier}' is not a usable table identifier.`)
    return parts.map(part => this.q(part)).join('.')
  }

  /** Which column a range applies to: the one being bucketed, or the model's first. */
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
   *
   * All three dialects emit identical ISO-8601 UTC bucket timestamps, including
   * Monday-start dates for `week`.
   */
  private bucket(column: string, grain: Grain, timezone: string, anchor?: string, isTimestamptz = false): string {
    const validTz = validTimezone(timezone)

    if (this.dialect === 'postgres') {
      const local = isTimestamptz
        ? `(${column} AT TIME ZONE ${literal(validTz)})`
        : `((${column} AT TIME ZONE 'UTC') AT TIME ZONE ${literal(validTz)})`
      return `to_char(date_trunc(${literal(grain)}, ${local}), ${literal(FORMATS[grain].postgres)})`
    }

    if (this.dialect === 'mysql') {
      const minutes = offsetMinutes(validTz, anchor)
      const local = minutes === 0 ? column : `DATE_ADD(${column}, INTERVAL ${minutes} MINUTE)`
      if (grain === 'week')
        return `DATE_FORMAT(DATE_SUB(${local}, INTERVAL WEEKDAY(${local}) DAY), '%Y-%m-%dT00:00:00Z')`
      return `DATE_FORMAT(${local}, ${literal(FORMATS[grain].mysql)})`
    }

    const local = `datetime(${column}, ${literal(sqliteShift(validTz, anchor))})`
    if (grain === 'week')
      return `strftime('%Y-%m-%dT00:00:00Z', ${local}, '-' || ((CAST(strftime('%w', ${local}) AS INTEGER) + 6) % 7) || ' days')`
    return `strftime(${literal(FORMATS[grain].sqlite)}, ${local})`
  }

  /** Rows to series, with the total computed accurately for every aggregate. */
  private shape(
    rows: any[],
    query: BlockQuery,
    aggregate: Aggregate,
    grain?: Grain,
  ): { result: QueryResult, hasValidValue: boolean } {
    interface RowItem {
      t: string
      internalT: string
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
      return {
        t: isNullBucket ? '(none)' : String(row.bucket),
        internalT: isNullBucket ? NULL_KEY_PREFIX : String(row.bucket),
        value: hasValue ? numeric : 0,
        hasValue,
        weight,
      }
    }

    if (query.time && query.dimension) {
      const bySeries = new Map<string, { label: string, items: RowItem[] }>()
      const bucketMap = new Map<string, string>()
      const all: RowItem[] = []

      for (const row of rows) {
        const isNullSeries = row.series === null || row.series === undefined
        const internalKey = isNullSeries ? NULL_KEY_PREFIX : String(row.series)
        const label = isNullSeries ? '(none)' : String(row.series)
        const item = toRowItem(row)
        bucketMap.set(item.internalT, item.t)
        all.push(item)
        const entry = bySeries.get(internalKey)
        if (entry)
          entry.items.push(item)
        else bySeries.set(internalKey, { label, items: [item] })
      }

      // Align every series onto the sorted union of time buckets so charts
      // indexing by position plot every series on the same X axis.
      const unionEntries = [...bucketMap.entries()].sort((a, b) => a[1].localeCompare(b[1]))
      const series: Series[] = [...bySeries.entries()].map(([internalKey, { label, items }]) => {
        const byBucket = new Map(items.map(item => [item.internalT, item.value]))
        const entry: Series & { __internalKey?: string } = {
          key: label,
          total: computeTotal(items),
          points: unionEntries.map(([bKey, bLabel]) => ({ t: bLabel, value: byBucket.get(bKey) ?? 0 })),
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

/** A string literal for a fragment that cannot be parameterised, from a closed set. */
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

/**
 * Resolve a zone's offset in minutes without depending on the host's local
 * timezone (uses `formatToParts` + `Date.UTC`), anchored to `anchor` when given.
 */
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
