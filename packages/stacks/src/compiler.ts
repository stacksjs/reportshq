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
const DEFAULT_DIMENSION_LIMIT = 500
const MAX_DIMENSION_LIMIT = 500
const MAX_TIME_LIMIT = 10_000

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,6}))?)?(?:Z|([+-])(\d{2}):?(\d{2}))?)?$/

interface ParsedDateBound {
  epochMs: number
  isoUtc: string
  mysqlUtc: string
}

function parseDateBound(raw: unknown, label: string): ParsedDateBound {
  if (typeof raw !== 'string')
    throw new SemanticError(`'${label}' must be an ISO-8601 date string.`)

  const trimmed = raw.trim()
  const match = ISO_DATE_RE.exec(trimmed)
  if (!match)
    throw new SemanticError(`'${trimmed}' is not a valid ISO-8601 date for '${label}'.`)

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = match[4] !== undefined ? Number(match[4]) : 0
  const minute = match[5] !== undefined ? Number(match[5]) : 0
  const second = match[6] !== undefined ? Number(match[6]) : 0

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59)
    throw new SemanticError(`'${trimmed}' is not a valid calendar date for '${label}'.`)

  // Verify calendar validity (rejects e.g. 2026-02-30).
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute, second))
  if (
    check.getUTCFullYear() !== year
    || check.getUTCMonth() !== month - 1
    || check.getUTCDate() !== day
  ) {
    throw new SemanticError(`'${trimmed}' is not a valid calendar date for '${label}'.`)
  }

  let offsetMs = 0
  if (match[8]) {
    const sign = match[8] === '+' ? 1 : -1
    const tzH = Number(match[9])
    const tzM = Number(match[10])
    if (tzH > 23 || tzM > 59)
      throw new SemanticError(`'${trimmed}' has an invalid timezone offset for '${label}'.`)
    offsetMs = sign * (tzH * 60 + tzM) * 60_000
  }

  const epochMs = check.getTime() - offsetMs
  const utc = new Date(epochMs)
  const isoUtc = utc.toISOString().replace(/\.\d{3}Z$/, 'Z')
  const mysqlUtc = isoUtc.slice(0, 19).replace('T', ' ')

  return { epochMs, isoUtc, mysqlUtc }
}

function isScalarFilterValue(value: unknown): value is string | number | boolean {
  if (typeof value === 'string' || typeof value === 'boolean')
    return true
  return typeof value === 'number' && Number.isFinite(value)
}

export class Compiler {
  constructor(
    private readonly registry: Registry,
    private readonly db: Db,
    private readonly dialect: Dialect = 'sqlite',
  ) {}

  async run(query: BlockQuery, timezone = 'UTC'): Promise<QueryResult> {
    const model = this.registry.model(query.model)
    const measure = this.registry.measure(query.model, query.measure)

    const dimensionModel = query.dimension?.model ?? query.model
    const timeModel = query.time?.model ?? query.model

    if (query.time && timeModel !== query.model) {
      throw new SemanticError(
        `A report buckets by a date on the model it measures. '${query.time.key}' belongs to '${timeModel}', not '${query.model}'.`,
      )
    }

    const fromBound = query.from !== undefined && query.from !== '' ? parseDateBound(query.from, 'from') : undefined
    const toBound = query.to !== undefined && query.to !== '' ? parseDateBound(query.to, 'to') : undefined

    const baseTable = this.qTable(model.table)
    const usedAliases = new Set<string>([model.table])

    const allocateAlias = (table: string, hint: string): { ref: string, decl: string } => {
      if (!usedAliases.has(table)) {
        usedAliases.add(table)
        const ref = this.qTable(table)
        return { ref, decl: ref }
      }
      let candidate = `rhq_${hint}`
      let suffix = 2
      while (usedAliases.has(candidate)) {
        candidate = `rhq_${hint}_${suffix++}`
      }
      usedAliases.add(candidate)
      const ref = this.q(candidate)
      return { ref, decl: `${this.qTable(table)} AS ${ref}` }
    }

    // Crossing a one-to-many join multiplies base rows, inflating sum/avg/min/max
    // AND COUNT(*). Refuse every measure when `fansOut` is true.
    let join = ''
    let dimensionTableRef = baseTable

    if (query.dimension && dimensionModel !== query.model) {
      const relation = this.registry.relation(query.model, dimensionModel, query.dimension.relation)

      if (relation.fansOut) {
        throw new SemanticError(
          `'${query.measure}' reads several rows per one ${query.model} once joined to ${dimensionModel}, so aggregating it would count each ${query.model} more than once. Measure ${dimensionModel} instead.`,
        )
      }

      if (relation.through) {
        const through = allocateAlias(relation.through.table, `through_${relation.name}`)
        const target = allocateAlias(relation.table, relation.name)
        dimensionTableRef = target.ref
        join = ` LEFT JOIN ${through.decl} ON ${through.ref}.${this.q(relation.through.foreignKey)} = ${baseTable}.${this.q(relation.through.ownerKey ?? 'id')}`
          + ` LEFT JOIN ${target.decl} ON ${target.ref}.${this.q(relation.ownerKey ?? 'id')} = ${through.ref}.${this.q(relation.foreignKey)}`
      }
      else {
        const target = allocateAlias(relation.table, relation.name)
        dimensionTableRef = target.ref
        join = ` LEFT JOIN ${target.decl} ON ${target.ref}.${this.q(relation.ownerKey ?? 'id')} = ${baseTable}.${this.q(relation.foreignKey)}`
      }
    }

    const valueExpr = this.aggregateExpr(measure.aggregate, baseTable, measure.column)
    const weightSelect = measure.aggregate === 'avg' ? `, COUNT(${baseTable}.${this.q(measure.column!)}) AS weight` : ''

    const grain = query.time ? (query.grain !== undefined ? Registry.grain(query.grain) : 'day') : undefined
    const hasBoth = Boolean(query.time && query.dimension)

    let selectCols = `'total' AS bucket, ${valueExpr} AS value${weightSelect}`
    let groupBy = ''
    let order = ''

    if (hasBoth) {
      const timeInfo = this.registry.timeInfo(query.model, query.time!.key)
      const timeCol = `${baseTable}.${this.q(timeInfo.column)}`
      const dimCol = `${dimensionTableRef}.${this.q(this.registry.dimension(dimensionModel, query.dimension!.key))}`
      const bucketExpr = this.bucket(timeCol, grain!, timezone, fromBound?.isoUtc, timeInfo.tz)
      selectCols = `${bucketExpr} AS bucket, ${dimCol} AS series, ${valueExpr} AS value${weightSelect}`
      groupBy = ` GROUP BY ${bucketExpr}, ${dimCol}`
      order = ' ORDER BY 1 ASC, 2 ASC'
    }
    else if (query.time) {
      const timeInfo = this.registry.timeInfo(query.model, query.time.key)
      const timeCol = `${baseTable}.${this.q(timeInfo.column)}`
      const bucketExpr = this.bucket(timeCol, grain!, timezone, fromBound?.isoUtc, timeInfo.tz)
      selectCols = `${bucketExpr} AS bucket, ${valueExpr} AS value${weightSelect}`
      groupBy = ` GROUP BY ${bucketExpr}`
      order = ' ORDER BY 1 ASC'
    }
    else if (query.dimension) {
      const dimCol = `${dimensionTableRef}.${this.q(this.registry.dimension(dimensionModel, query.dimension.key))}`
      selectCols = `${dimCol} AS bucket, ${valueExpr} AS value${weightSelect}`
      groupBy = ` GROUP BY ${dimCol}`
      order = this.dialect === 'postgres' ? ' ORDER BY 2 DESC NULLS LAST' : ' ORDER BY 2 DESC'
    }

    const { where, values } = this.buildWhere(query, baseTable, fromBound, toBound)

    let limit = ''
    if (query.dimension && !query.time) {
      const requested = typeof query.limit === 'number' && Number.isFinite(query.limit) ? Math.floor(query.limit) : DEFAULT_DIMENSION_LIMIT
      limit = ` LIMIT ${Math.max(1, Math.min(MAX_DIMENSION_LIMIT, requested))}`
    }
    else if (query.time) {
      const requested = typeof query.limit === 'number' && Number.isFinite(query.limit) ? Math.floor(query.limit) : MAX_TIME_LIMIT
      limit = ` LIMIT ${Math.max(1, Math.min(MAX_TIME_LIMIT, requested))}`
    }

    const sql = `SELECT ${selectCols} FROM ${baseTable}${join}${where}${groupBy}${order}${limit}`
    const rows = await this.db.unsafe(sql, values)
    const shaped = this.shape(rows, query, measure.aggregate, grain)

    if (measure.unit)
      shaped.unit = measure.unit

    if (query.compare && fromBound && toBound && toBound.epochMs > fromBound.epochMs) {
      const spanMs = toBound.epochMs - fromBound.epochMs
      const prevFrom = new Date(fromBound.epochMs - spanMs)
      const prevFromBound: ParsedDateBound = {
        epochMs: prevFrom.getTime(),
        isoUtc: prevFrom.toISOString().replace(/\.\d{3}Z$/, 'Z'),
        mysqlUtc: prevFrom.toISOString().slice(0, 19).replace('T', ' '),
      }
      const prevWhere = this.buildWhere(query, baseTable, prevFromBound, fromBound)
      const prevSql = `SELECT ${valueExpr} AS value FROM ${baseTable}${join}${prevWhere.where}`
      const prevRows = await this.db.unsafe(prevSql, prevWhere.values)
      const rawPrev = prevRows?.[0]?.value
      const prevTotal = rawPrev === null || rawPrev === undefined ? 0 : Number(rawPrev)
      shaped.comparison = {
        change: prevTotal === 0 || !Number.isFinite(prevTotal)
          ? null
          : (shaped.total - prevTotal) / Math.abs(prevTotal),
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
    fromBound?: ParsedDateBound,
    toBound?: ParsedDateBound,
  ): { where: string, values: unknown[] } {
    const values: unknown[] = []
    const wheres: string[] = []
    const pushValue = (val: unknown): string => {
      values.push(val)
      return this.dialect === 'postgres' ? `$${values.length}` : '?'
    }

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

      const col = `${baseTable}.${this.q(this.registry.dimension(query.model, filter.key))}`

      if (filter.op === 'in' || filter.op === 'not_in') {
        if (!Array.isArray(filter.value) || filter.value.length === 0)
          throw new SemanticError(`Filter '${filter.key}' with operator '${filter.op}' requires a non-empty array of values.`)
        if (filter.value.length > MAX_IN_VALUES)
          throw new SemanticError(`Filter '${filter.key}' accepts at most ${MAX_IN_VALUES} values.`)
        const placeholders: string[] = []
        for (const item of filter.value) {
          if (!isScalarFilterValue(item))
            throw new SemanticError(`Filter '${filter.key}' values must be strings, numbers, or booleans.`)
          placeholders.push(pushValue(item))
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
        else
          wheres.push(`${col} LIKE ${p} ESCAPE '!'`)
        continue
      }

      const op = OPERATORS[filter.op]!
      const p = pushValue(filter.value)
      if (filter.op === '!=')
        wheres.push(`(${col} ${op} ${p} OR ${col} IS NULL)`)
      else if (filter.op === 'like' && this.dialect === 'postgres')
        wheres.push(`CAST(${col} AS TEXT) LIKE ${p}`)
      else
        wheres.push(`${col} ${op} ${p}`)
    }

    return {
      where: wheres.length ? ` WHERE ${wheres.join(' AND ')}` : '',
      values,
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
      // For `timestamptz`, `col AT TIME ZONE tz` yields naive local `timestamp`.
      // For naive UTC `timestamp`, `(col AT TIME ZONE 'UTC') AT TIME ZONE tz`
      // interprets the stored value as UTC first, then converts to naive local
      // `timestamp`, keeping `date_trunc` independent of the Postgres session TZ.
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
  private shape(rows: any[], query: BlockQuery, aggregate: Aggregate, grain?: Grain): QueryResult {
    interface RowItem {
      t: string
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
      const weight = row.weight === null || row.weight === undefined ? 1 : Number(row.weight)
      const hasValue = aggregate === 'avg' ? (hasRaw && weight > 0) : hasRaw
      return {
        t: row.bucket === null || row.bucket === undefined ? '(none)' : String(row.bucket),
        value: hasValue ? Number(row.value) : 0,
        hasValue,
        weight: Number.isFinite(weight) ? weight : 1,
      }
    }

    if (query.time && query.dimension) {
      const bySeries = new Map<string, RowItem[]>()
      const bucketSet = new Set<string>()
      const all: RowItem[] = []

      for (const row of rows) {
        const key = row.series === null || row.series === undefined ? '(none)' : String(row.series)
        const item = toRowItem(row)
        bucketSet.add(item.t)
        all.push(item)
        const list = bySeries.get(key)
        if (list)
          list.push(item)
        else bySeries.set(key, [item])
      }

      // Align every series onto the sorted union of time buckets so charts
      // indexing by position plot every series on the same X axis.
      const unionBuckets = [...bucketSet].sort()
      const series: Series[] = [...bySeries.entries()].map(([key, items]) => {
        const byBucket = new Map(items.map(item => [item.t, item.value]))
        return {
          key,
          total: computeTotal(items),
          points: unionBuckets.map(t => ({ t, value: byBucket.get(t) ?? 0 })),
        }
      })

      return { series, total: computeTotal(all), grain, comparison: null }
    }

    const rawPoints = rows.map(toRowItem)
    const total = computeTotal(rawPoints)
    const points = rawPoints.map(({ t, value }) => ({ t, value }))

    const series: Series[] = query.dimension && !query.time
      ? points.map(point => ({ key: point.t, total: point.value, points: [point] }))
      : [{ key: query.measure, total, points }]

    return {
      series,
      total,
      grain,
      comparison: null,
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
