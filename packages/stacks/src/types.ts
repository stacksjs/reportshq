/**
 * The shapes the whole package agrees on.
 *
 * Deliberately identical to what `reportshq/laravel` returns and what the
 * compiled chart components read. Three implementations of one product can
 * afford different internals; they cannot afford different answers, and the
 * fastest way to get different answers is a second definition of a series.
 */

/** One point on one series. `t` is a bucket label, not a timestamp to re-parse. */
export interface Point {
  t: string
  value: number
}

/** A series always carries its own total: every consumer needs it. */
export interface Series {
  key: string
  total: number
  points: Point[]
}

export type MeasureUnit = 'number' | 'currency' | 'percent'

export type CompareMode = boolean | 'previous' | 'yoy' | 'mom'

export type SortOrder = 'value_desc' | 'value_asc' | 'label_asc' | 'label_desc'

export interface QueryComparison {
  change: number | null
  previousTotal?: number | null
  mode?: 'previous' | 'yoy' | 'mom'
  /** Optional aligned prior-period series for dashed line overlays. */
  series?: Series[]
}

export interface TableColumnMeta {
  key: string
  label: string
  unit?: MeasureUnit
}

export interface PivotResult {
  rows: string[]
  columns: string[]
  cells: Record<string, Record<string, number>>
  rowTotals: Record<string, number>
  colTotals: Record<string, number>
  grandTotal: number
}

export interface QueryResult {
  series: Series[]
  total: number
  grain?: Grain
  unit?: MeasureUnit
  comparison?: QueryComparison | null
  /** Present on multi-measure queries (multi-column tables & combo charts). */
  columns?: TableColumnMeta[]
  /** Structured rows for multi-measure tables. */
  tableRows?: Array<Record<string, string | number | null>>
  /** Present on 2D pivot queries (`dimension` + `secondaryDimension`). */
  pivot?: PivotResult
}

export type Grain =
  | 'hour'
  | 'day'
  | 'week'
  | 'month'
  | 'quarter'
  | 'year'
  | 'day_of_week'
  | 'hour_of_day'

export const GRAINS: readonly Grain[] = [
  'hour',
  'day',
  'week',
  'month',
  'quarter',
  'year',
  'day_of_week',
  'hour_of_day',
] as const

export type DatePreset =
  | '7d'
  | '14d'
  | '30d'
  | '90d'
  | 'mtd'
  | 'qtd'
  | 'ytd'
  | 'last_month'
  | 'last_quarter'
  | 'last_year'

export const DATE_PRESETS: readonly DatePreset[] = [
  '7d',
  '14d',
  '30d',
  '90d',
  'mtd',
  'qtd',
  'ytd',
  'last_month',
  'last_quarter',
  'last_year',
] as const

export type Dialect = 'sqlite' | 'mysql' | 'postgres'

/** How a measure is computed. `count` needs no column; the rest do. */
export type Aggregate = 'count' | 'count_distinct' | 'sum' | 'avg' | 'min' | 'max'

export const AGGREGATES: readonly Aggregate[] = ['count', 'count_distinct', 'sum', 'avg', 'min', 'max'] as const

export type FormulaOp = 'ratio' | 'add' | 'subtract' | 'multiply'

export const FORMULA_OPS: readonly FormulaOp[] = ['ratio', 'add', 'subtract', 'multiply'] as const

export interface MeasureFormula {
  op: FormulaOp
  left: string
  right: string
}

export const FILTER_OPERATORS = [
  '=',
  '!=',
  '>',
  '>=',
  '<',
  '<=',
  'like',
  'contains',
  'starts_with',
  'in',
  'not_in',
] as const

export type FilterOperator = (typeof FILTER_OPERATORS)[number]

export type ScopeValue = string | number | boolean | null

export type ScopeMap = Record<string, ScopeValue | ScopeValue[]>

export interface MeasureDescription {
  aggregate?: Aggregate | 'formula'
  column?: string
  /** Optional allowlisted predicates applied inside this measure (`CASE WHEN`). */
  filter?: BlockFilter[]
  /** Derived formula combining two other measures on the same model. */
  formula?: MeasureFormula
  /** Formatting hint for the chart, never used in the query. */
  unit?: MeasureUnit
}

/**
 * A time column description. Pass a bare column name for naive UTC timestamps
 * (the Stacks/Laravel default), or `{ column, tz: true }` for Postgres `timestamptz`.
 */
export type TimeColumnDescription = string | { column: string, tz?: boolean }

export interface ModelDescription {
  /** The table the model lives in. Resolved from the model, never guessed. */
  table: string
  /** What may be added up. Nothing outside this is reachable. */
  measures: Record<string, MeasureDescription>
  /** Which columns are dates worth bucketing by. */
  time: Record<string, TimeColumnDescription>
  /** What may be grouped by. */
  dimensions: Record<string, string>
  /** Relations a dimension or filter may cross, by name to the foreign table and keys. */
  relations?: Record<string, RelationDescription>
  /** Default column predicates always applied to every query on this model. */
  where?: Record<string, ScopeValue>
  /** Soft-delete timestamp column; automatically adds `col IS NULL` to every query. */
  softDeleteColumn?: string
  /** Allowlisted columns returned by drill-through row previews (never `SELECT *`). */
  drillThroughColumns?: string[]
  /** Per-viewer row-level tenant scoping callback (e.g. `{ team_id: viewer.teamId }`). */
  scope?: (viewer: unknown) => ScopeMap | undefined
}

export interface RelationDescription {
  table: string
  /**
   * The table this relation passes through, when it is not direct.
   *
   * An order reaches a product only by way of its lines, and describing that
   * hop is what makes the fan-out visible instead of implied.
   */
  through?: { table: string, foreignKey: string, ownerKey?: string }
  /** Column on this model holding the foreign key. */
  foreignKey: string
  /** Column on the related table it points at. Defaults to `id`. */
  ownerKey?: string
  /**
   * Whether crossing this relation multiplies rows of the base table.
   *
   * The single most important flag in the file. A measure summed across a
   * one-to-many join counts its row once per match, so revenue by product
   * across order lines counts an order once per line. The compiler refuses
   * rather than answering, because the wrong number is plausible.
   *
   * Defaults to `true` when `through` is configured unless explicitly `false`.
   */
  fansOut?: boolean
}

export interface RunRange {
  from?: string
  to?: string
  preset?: DatePreset
}

export interface RunOptions {
  /** Non-overridable row-level tenant scope predicates applied to every query. */
  scope?: ScopeMap
  /** Authenticated viewer passed to model-level `scope(viewer)` callbacks. */
  viewer?: unknown
  /** Dashboard-level filter values fanned out to every compatible block. */
  reportFilters?: ScopeMap
  /** Bypass query cache and compute fresh results from the database. */
  fresh?: boolean
}

export interface BlockFilter {
  model?: string
  relation?: string
  key: string
  op: string
  value: unknown
}

/** A block's query, as stored and as posted by the builder. */
export interface BlockQuery {
  model: string
  measure: string
  /** Optional extra measures on the same model (multi-column tables & combo charts). */
  measures?: string[]
  dimension?: { model?: string, key: string, relation?: string }
  /** Second dimension for 2D pivot tables (`rows x columns`). */
  secondaryDimension?: { model?: string, key: string, relation?: string }
  time?: { model?: string, key: string }
  grain?: Grain
  from?: string
  to?: string
  preset?: DatePreset
  filters?: BlockFilter[]
  limit?: number
  sort?: SortOrder
  /** Roll truncated dimension groups beyond `limit` into an `'Other'` bucket. */
  otherBucket?: boolean
  /** Compute a running cumulative total across ordered time buckets. */
  cumulative?: boolean
  /** Trailing N-bucket simple moving average (clamped 2..90). */
  rollingWindow?: number
  compare?: CompareMode
}

export type BlockKind =
  | 'big_number'
  | 'line'
  | 'area'
  | 'area_stacked'
  | 'bar'
  | 'bar_stacked'
  | 'bar_stacked_100'
  | 'donut'
  | 'table'
  | 'pivot'
  | 'combo'
  | 'funnel'
  | 'heatmap'
  | 'note'

export interface GoalConfig {
  value: number
  label?: string
}

export interface TableThreshold {
  column?: string
  op: '>' | '>=' | '<' | '<=' | '='
  value: number
  tone: 'good' | 'warn' | 'bad'
}

export interface ReportFilterDefinition {
  key: string
  label: string
  type?: 'select' | 'multi' | 'text'
  options?: Array<{ value: string, label: string }>
  defaultValue?: ScopeValue | ScopeValue[]
}

export interface DrillThroughOptions {
  timezone?: string
  scope?: ScopeMap
  viewer?: unknown
  reportFilters?: ScopeMap
  /** Filter rows to a specific clicked dimension label (or `'(none)'`). */
  dimensionValue?: string | null
  /** Filter rows to a specific clicked time bucket label. */
  bucket?: string
  limit?: number
  offset?: number
}

export interface DrillThroughResult {
  columns: string[]
  rows: Array<Record<string, unknown>>
  total: number
  limit: number
  offset: number
}

/** A block as the runner returns it: geometry, identity, and either data or a reason. */
export interface RenderedBlock {
  id?: number
  kind: BlockKind
  title?: string
  body?: string
  unit?: MeasureUnit
  currency?: string
  invert?: boolean
  goal?: GoalConfig
  tab?: string
  mode?: 'default' | 'cohort'
  thresholds?: TableThreshold[]
  x: number
  y: number
  w: number
  h: number
  series: Series[]
  total: number
  grain?: Grain
  comparison?: QueryComparison | null
  columns?: TableColumnMeta[]
  tableRows?: Array<Record<string, string | number | null>>
  pivot?: PivotResult
  cachedAt?: string | null
  queryMeta?: {
    model: string
    measure: string
    dimensionKey?: string
    timeKey?: string
    drillable: boolean
  }
  /** Null when the block ran. A sentence when it would not, never an exception. */
  error: string | null
}
