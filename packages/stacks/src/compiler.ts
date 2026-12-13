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
const DEFAULT_DIMENSION_LIMIT = 500
const MAX_DIMENSION_LIMIT = 500
const MAX_TIME_LIMIT = 10_000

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

    // Crossing a one-to-many join multiplies base rows, inflating sum/avg/min/max
    // AND COUNT(*). Refuse every measure when `fansOut` is true.
    let join = ''
    let dimensionTableRef = this.q(model.table)

    if (query.dimension && dimensionModel !== query.model) {
      const relation = this.registry.relation(query.model, dimensionModel)

      if (relation.fansOut) {
        throw new SemanticError(
          `'${query.measure}' reads several rows per one ${query.model} once joined to ${dimensionModel}, so aggregating it would count each ${query.model} more than once. Measure ${dimensionModel} instead.`,
        )
      }

      const selfJoin = relation.table === model.table
      const targetAlias = selfJoin ? this.q(`rhq_${relation.name}`) : this.q(relation.table)
      const targetDecl = selfJoin ? `${this.q(relation.table)} AS ${targetAlias}` : targetAlias
      dimensionTableRef = targetAlias

      if (relation.through) {
        const throughSelf = relation.through.table === model.table
        const throughAlias = throughSelf ? this.q(`rhq_through_${relation.name}`) : this.q(relation.through.table)
        const throughDecl = throughSelf ? `${this.q(relation.through.table)} AS ${throughAlias}` : throughAlias
        join = ` LEFT JOIN ${throughDecl} ON ${throughAlias}.${this.q(relation.through.foreignKey)} = ${this.q(model.table)}.${this.q(relation.through.ownerKey ?? 'id')}`
          + ` LEFT JOIN ${targetDecl} ON ${targetAlias}.${this.q(relation.ownerKey ?? 'id')} = ${throughAlias}.${this.q(relation.foreignKey)}`
      }
      else {
        join = ` LEFT JOIN ${targetDecl} ON ${targetAlias}.${this.q(relation.ownerKey ?? 'id')} = ${this.q(model.table)}.${this.q(relation.foreignKey)}`
      }
    }

    const baseTable = this.q(model.table)
    const valueExpr = measure.aggregate === 'count'
      ? `COUNT(*)`
      : `${measure.aggregate.toUpperCase()}(${baseTable}.${this.q(measure.column!)})`
    const weightSelect = measure.aggregate === 'avg' ? `, COUNT(${baseTable}.${this.q(measure.column!)}) AS weight` : ''

    const values: unknown[] = []
    const wheres: string[] = []
    const pushValue = (val: unknown): string => {
      values.push(val)
      return this.dialect === 'postgres' ? `$${values.length}` : '?'
    }

    const grain = query.time ? (query.grain !== undefined ? Registry.grain(query.grain) : 'day') : undefined
    const hasBoth = Boolean(query.time && query.dimension)

    let selectCols = `'total' AS bucket, ${valueExpr} AS value${weightSelect}`
    let groupBy = ''
    let order = ''

    if (hasBoth) {
      const timeCol = `${baseTable}.${this.q(this.registry.time(query.model, query.time!.key))}`
      const dimCol = `${dimensionTableRef}.${this.q(this.registry.dimension(dimensionModel, query.dimension!.key))}`
      const bucketExpr = this.bucket(timeCol, grain!, timezone, query.from)
      selectCols = `${bucketExpr} AS bucket, ${dimCol} AS series, ${valueExpr} AS value${weightSelect}`
      groupBy = ` GROUP BY ${bucketExpr}, ${dimCol}`
      order = ' ORDER BY 1 ASC, 2 ASC'
    }
    else if (query.time) {
      const timeCol = `${baseTable}.${this.q(this.registry.time(query.model, query.time.key))}`
      const bucketExpr = this.bucket(timeCol, grain!, timezone, query.from)
      selectCols = `${bucketExpr} AS bucket, ${valueExpr} AS value${weightSelect}`
      groupBy = ` GROUP BY ${bucketExpr}`
      order = ' ORDER BY 1 ASC'
    }
    else if (query.dimension) {
      const dimCol = `${dimensionTableRef}.${this.q(this.registry.dimension(dimensionModel, query.dimension.key))}`
      selectCols = `${dimCol} AS bucket, ${valueExpr} AS value${weightSelect}`
      groupBy = ` GROUP BY ${dimCol}`
      order = ' ORDER BY 2 DESC'
    }

    if (query.from) {
      const col = `${baseTable}.${this.q(this.timeColumn(query))}`
      const p = pushValue(query.from)
      wheres.push(this.dialect === 'sqlite' ? `datetime(${col}) >= datetime(${p})` : `${col} >= ${p}`)
    }

    if (query.to) {
      const col = `${baseTable}.${this.q(this.timeColumn(query))}`
      const p = pushValue(query.to)
      wheres.push(this.dialect === 'sqlite' ? `datetime(${col}) < datetime(${p})` : `${col} < ${p}`)
    }

    const filters = query.filters ?? []
    if (filters.length > MAX_FILTERS)
      throw new SemanticError(`A query may carry at most ${MAX_FILTERS} filters.`)

    for (const filter of filters) {
      if (!filter || typeof filter !== 'object' || typeof filter.op !== 'string' || !Object.hasOwn(OPERATORS, filter.op))
        throw new SemanticError(`'${String(filter?.op)}' is not a filter operator. Use one of: ${Object.keys(OPERATORS).join(', ')}.`)

      const col = `${baseTable}.${this.q(this.registry.dimension(query.model, filter.key))}`

      if (filter.value === null || filter.value === undefined) {
        if (filter.op === '=') {
          wheres.push(`${col} IS NULL`)
          continue
        }
        if (filter.op === '!=') {
          wheres.push(`${col} IS NOT NULL`)
          continue
        }
      }

      if (filter.op === 'contains' || filter.op === 'starts_with') {
        const escaped = escapeLike(String(filter.value ?? ''))
        const pattern = filter.op === 'contains' ? `%${escaped}%` : `${escaped}%`
        const p = pushValue(pattern)
        const likeOp = this.dialect === 'postgres' ? 'ILIKE' : 'LIKE'
        wheres.push(`${col} ${likeOp} ${p} ESCAPE '\\'`)
        continue
      }

      const op = OPERATORS[filter.op]!
      const p = pushValue(filter.value)
      if (filter.op === '!=')
        wheres.push(`(${col} ${op} ${p} OR ${col} IS NULL)`)
      else
        wheres.push(`${col} ${op} ${p}`)
    }

    const where = wheres.length ? ` WHERE ${wheres.join(' AND ')}` : ''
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

    return this.shape(rows, query, measure.aggregate, grain)
  }

  /** Quote an identifier using the active SQL dialect. */
  private q(identifier: string): string {
    if (!/^[A-Za-z_][\w$]*$/.test(identifier))
      throw new SemanticError(`'${identifier}' is not a usable identifier.`)

    return this.dialect === 'mysql' ? `\`${identifier}\`` : `"${identifier}"`
  }

  /** Which column a range applies to: the one being bucketed, or the model's first. */
  private timeColumn(query: BlockQuery): string {
    if (query.time)
      return this.registry.time(query.model, query.time.key)

    const model = this.registry.model(query.model)
    const first = Object.values(model.time)[0]

    if (!first)
      throw new SemanticError(`'${query.model}' has no time column, so it cannot be filtered by a date range.`)

    return first
  }

  /**
   * A date column, truncated to a grain, in the reader's timezone.
   */
  private bucket(column: string, grain: Grain, timezone: string, anchor?: string): string {
    const validTz = validTimezone(timezone)

    if (this.dialect === 'postgres') {
      // Shift via validated timezone offset on naive timestamps and UTC-normalized
      // timestamptz safely: date_trunc in the target timezone, formatted cleanly.
      const local = `(${column} AT TIME ZONE ${literal(validTz)})`
      return `to_char(date_trunc(${literal(grain)}, ${local}), ${literal(FORMATS[grain].postgres)})`
    }

    if (this.dialect === 'mysql') {
      const local = `CONVERT_TZ(${column}, '+00:00', ${literal(offsetFor(validTz, anchor))})`
      return `DATE_FORMAT(${local}, ${literal(FORMATS[grain].mysql)})`
    }

    const local = `datetime(${column}, ${literal(sqliteShift(validTz, anchor))})`
    return `strftime(${literal(FORMATS[grain].sqlite)}, ${local})`
  }

  /** Rows to series, with the total computed accurately for every aggregate. */
  private shape(rows: any[], query: BlockQuery, aggregate: Aggregate, grain?: Grain): QueryResult {
    const computeTotal = (items: Array<{ value: number, weight: number }>): number => {
      if (items.length === 0)
        return 0
      if (aggregate === 'min')
        return Math.min(...items.map(item => item.value))
      if (aggregate === 'max')
        return Math.max(...items.map(item => item.value))
      if (aggregate === 'avg') {
        const totalWeight = items.reduce((sum, item) => sum + item.weight, 0)
        if (totalWeight <= 0)
          return 0
        return items.reduce((sum, item) => sum + item.value * item.weight, 0) / totalWeight
      }
      return items.reduce((sum, item) => sum + item.value, 0)
    }

    if (query.time && query.dimension) {
      const bySeries = new Map<string, Array<{ t: string, value: number, weight: number }>>()
      const all: Array<{ value: number, weight: number }> = []
      for (const row of rows) {
        const key = row.series === null || row.series === undefined ? '(none)' : String(row.series)
        const item = { t: String(row.bucket ?? ''), value: Number(row.value ?? 0), weight: Number(row.weight ?? 1) }
        all.push(item)
        const list = bySeries.get(key)
        if (list)
          list.push(item)
        else bySeries.set(key, [item])
      }

      const series: Series[] = [...bySeries.entries()].map(([key, items]) => ({
        key,
        total: computeTotal(items),
        points: items.map(({ t, value }) => ({ t, value })),
      }))

      return { series, total: computeTotal(all), grain, comparison: null }
    }

    const rawPoints = rows.map(row => ({
      t: row.bucket === null || row.bucket === undefined ? '(none)' : String(row.bucket),
      value: Number(row.value ?? 0),
      weight: Number(row.weight ?? 1),
    }))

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
  return value.replace(/[\\%_]/g, char => `\\${char}`)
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
}

const FORMATS: Record<Grain, { sqlite: string, mysql: string, postgres: string }> = {
  hour: { sqlite: '%Y-%m-%dT%H:00:00Z', mysql: '%Y-%m-%dT%H:00:00Z', postgres: 'YYYY-MM-DD"T"HH24:00:00"Z"' },
  day: { sqlite: '%Y-%m-%dT00:00:00Z', mysql: '%Y-%m-%dT00:00:00Z', postgres: 'YYYY-MM-DD"T"00:00:00"Z"' },
  week: { sqlite: '%Y-%W', mysql: '%x-%v', postgres: 'IYYY-IW' },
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

function offsetFor(timezone: string, anchor?: string): string {
  const minutes = offsetMinutes(timezone, anchor)
  const sign = minutes < 0 ? '-' : '+'
  const abs = Math.abs(minutes)
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`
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
