import type {
  DatePreset,
  Grain,
  MeasureDescription,
  ModelDescription,
  RelationDescription,
  ScopeValue,
  TimeColumnDescription,
} from './types'
import { AGGREGATES, DATE_PRESETS, FILTER_OPERATORS, FORMULA_OPS, GRAINS } from './types'

const IDENTIFIER_RE = /^[A-Za-z_][\w$]*$/
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function assertSafeKey(key: unknown, label: string): string {
  if (typeof key !== 'string' || !key.trim())
    throw new SemanticError(`${label} must be a non-empty string.`)
  if (FORBIDDEN_KEYS.has(key))
    throw new SemanticError(`${label} '${key}' is reserved and cannot be used.`)
  return key
}

function assertColumnIdentifier(value: unknown, label: string): string {
  if (typeof value !== 'string' || !IDENTIFIER_RE.test(value))
    throw new SemanticError(`${label} '${String(value)}' is not a valid column identifier.`)
  return value
}

function assertTableIdentifier(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim())
    throw new SemanticError(`${label} must be a non-empty table identifier.`)
  const segments = value.split('.')
  if (segments.length > 2 || segments.some(part => !IDENTIFIER_RE.test(part)))
    throw new SemanticError(`${label} '${value}' is not a valid table identifier.`)
  return value
}

function normalizeTimeEntry(entry: TimeColumnDescription, label: string): { column: string, tz: boolean } {
  if (typeof entry === 'string')
    return { column: assertColumnIdentifier(entry, label), tz: false }
  if (entry && typeof entry === 'object')
    return { column: assertColumnIdentifier(entry.column, label), tz: Boolean(entry.tz) }
  throw new SemanticError(`${label} must be a column name or { column, tz }.`)
}

function assertScopeValue(value: unknown, label: string): ScopeValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean')
    return value
  if (typeof value === 'number' && Number.isFinite(value))
    return value
  throw new SemanticError(`${label} must be a string, finite number, boolean, or null.`)
}

/**
 * What may be asked, and of what.
 *
 * **This is an allowlist, not a hint.** Nothing outside a description is
 * reachable by a query, which is the property that lets a block's configuration
 * arrive from a browser at all. Adding a column to a model does not expose it;
 * adding it here does. Without that rule, a dimension key in a URL is a column
 * name in a SELECT, and somebody eventually types `password`.
 *
 * A description names its own table rather than deriving one from the model
 * name. Pluralisation rules are a bad thing to bet a query on, and a model
 * whose table is `people` should not need the registry to know English.
 */
export class Registry {
  private readonly models = new Map<string, ModelDescription>()

  constructor(descriptions: Record<string, ModelDescription> = {}) {
    for (const [key, description] of Object.entries(descriptions))
      this.describe(key, description)
  }

  describe(key: string, description: ModelDescription): this {
    assertSafeKey(key, 'Model key')
    assertTableIdentifier(description?.table, `Table for '${key}'`)

    const measures: Record<string, MeasureDescription> = Object.create(null)
    for (const [measureKey, measure] of Object.entries(description.measures ?? {})) {
      assertSafeKey(measureKey, `Measure key on '${key}'`)
      if (measure.formula) {
        if (!(FORMULA_OPS as readonly string[]).includes(measure.formula.op)) {
          throw new SemanticError(
            `Formula measure '${measureKey}' on '${key}' has unknown operator '${String(measure.formula.op)}'. Use one of: ${FORMULA_OPS.join(', ')}.`,
          )
        }
        assertSafeKey(measure.formula.left, `Formula left operand on '${key}.${measureKey}'`)
        assertSafeKey(measure.formula.right, `Formula right operand on '${key}.${measureKey}'`)
        measures[measureKey] = {
          ...measure,
          aggregate: 'formula',
          formula: { ...measure.formula },
        }
      }
      else {
        if (!measure.aggregate || !(AGGREGATES as readonly string[]).includes(measure.aggregate)) {
          throw new SemanticError(
            `Measure '${measureKey}' on '${key}' has unknown aggregate '${String(measure.aggregate)}'. Use one of: ${AGGREGATES.join(', ')}.`,
          )
        }
        if (measure.column !== undefined)
          assertColumnIdentifier(measure.column, `Column for measure '${measureKey}' on '${key}'`)
        measures[measureKey] = {
          ...measure,
          ...(measure.filter ? { filter: measure.filter.map(f => ({ ...f })) } : {}),
        }
      }
    }

    // Verify every formula operand refers to an existing measure on this model without cycles.
    for (const [measureKey, measure] of Object.entries(measures)) {
      if (!measure.formula)
        continue
      const visit = (currentKey: string, stack: Set<string>): void => {
        if (stack.has(currentKey))
          throw new SemanticError(`Formula measure '${measureKey}' on '${key}' contains a circular reference via '${currentKey}'.`)
        const target = Object.hasOwn(measures, currentKey) ? measures[currentKey] : undefined
        if (!target)
          throw new SemanticError(`Formula measure '${measureKey}' on '${key}' references unknown measure '${currentKey}'.`)
        if (target.formula) {
          const next = new Set(stack)
          next.add(currentKey)
          visit(target.formula.left, next)
          visit(target.formula.right, next)
        }
      }
      const rootStack = new Set([measureKey])
      visit(measure.formula.left, rootStack)
      visit(measure.formula.right, rootStack)
    }

    const dimensions: Record<string, string> = Object.create(null)
    for (const [dimKey, col] of Object.entries(description.dimensions ?? {})) {
      assertSafeKey(dimKey, `Dimension key on '${key}'`)
      dimensions[dimKey] = assertColumnIdentifier(col, `Dimension '${dimKey}' on '${key}'`)
    }

    const time: Record<string, TimeColumnDescription> = Object.create(null)
    for (const [timeKey, entry] of Object.entries(description.time ?? {})) {
      assertSafeKey(timeKey, `Time key on '${key}'`)
      const normalized = normalizeTimeEntry(entry, `Time column '${timeKey}' on '${key}'`)
      time[timeKey] = typeof entry === 'string' ? normalized.column : normalized
    }

    let relations: Record<string, RelationDescription> | undefined
    if (description.relations) {
      relations = Object.create(null) as Record<string, RelationDescription>
      for (const [relKey, rel] of Object.entries(description.relations)) {
        assertSafeKey(relKey, `Relation key on '${key}'`)
        assertTableIdentifier(rel?.table, `Relation '${relKey}' table on '${key}'`)
        assertColumnIdentifier(rel?.foreignKey, `Relation '${relKey}' foreignKey on '${key}'`)
        if (rel.ownerKey !== undefined)
          assertColumnIdentifier(rel.ownerKey, `Relation '${relKey}' ownerKey on '${key}'`)
        if (rel.through) {
          assertTableIdentifier(rel.through.table, `Relation '${relKey}' through.table on '${key}'`)
          assertColumnIdentifier(rel.through.foreignKey, `Relation '${relKey}' through.foreignKey on '${key}'`)
          if (rel.through.ownerKey !== undefined)
            assertColumnIdentifier(rel.through.ownerKey, `Relation '${relKey}' through.ownerKey on '${key}'`)
        }
        relations[relKey] = {
          ...rel,
          // Fail safe: `through` relations fan out unless explicitly declared `fansOut: false`.
          fansOut: rel.fansOut ?? Boolean(rel.through),
        }
      }
    }

    let where: Record<string, ScopeValue> | undefined
    if (description.where) {
      where = Object.create(null) as Record<string, ScopeValue>
      for (const [column, value] of Object.entries(description.where)) {
        assertSafeKey(column, `Where column on '${key}'`)
        const col = assertColumnIdentifier(column, `Where column '${column}' on '${key}'`)
        where[col] = assertScopeValue(value, `Where value for '${column}' on '${key}'`)
      }
    }

    let softDeleteColumn: string | undefined
    if (description.softDeleteColumn !== undefined)
      softDeleteColumn = assertColumnIdentifier(description.softDeleteColumn, `softDeleteColumn on '${key}'`)

    let drillThroughColumns: string[] | undefined
    if (description.drillThroughColumns !== undefined) {
      drillThroughColumns = []
      const seenCols = new Set<string>()
      for (const col of description.drillThroughColumns) {
        const valid = assertColumnIdentifier(col, `drillThroughColumns entry on '${key}'`)
        if (!seenCols.has(valid)) {
          seenCols.add(valid)
          drillThroughColumns.push(valid)
        }
      }
    }

    const scopeFn = typeof description.scope === 'function' ? description.scope : undefined

    this.models.set(key, {
      table: description.table,
      measures,
      dimensions,
      time,
      ...(relations ? { relations } : {}),
      ...(where ? { where } : {}),
      ...(softDeleteColumn ? { softDeleteColumn } : {}),
      ...(drillThroughColumns ? { drillThroughColumns } : {}),
      ...(scopeFn ? { scope: scopeFn } : {}),
    })
    return this
  }

  has(key: string): boolean {
    return this.models.has(key)
  }

  /** The description, or a refusal naming what was asked for. */
  model(key: string): ModelDescription {
    const found = this.models.get(key)

    if (!found)
      throw new SemanticError(`No model called '${key}' has been described.`)

    return found
  }

  keys(): string[] {
    return [...this.models.keys()].sort()
  }

  hasTime(key: string): boolean {
    const found = this.models.get(key)
    return Boolean(found && Object.keys(found.time).length > 0)
  }

  measure(modelKey: string, measureKey: string): MeasureDescription {
    const model = this.model(modelKey)
    const measure = Object.hasOwn(model.measures, measureKey) ? model.measures[measureKey] : undefined

    if (!measure) {
      throw new SemanticError(
        `'${modelKey}' has no measure called '${measureKey}'. It has: ${Object.keys(model.measures).join(', ') || 'none'}.`,
      )
    }

    if (measure.formula)
      return measure

    if (!measure.aggregate || !(AGGREGATES as readonly string[]).includes(measure.aggregate)) {
      throw new SemanticError(
        `Measure '${measureKey}' on '${modelKey}' has unknown aggregate '${String(measure.aggregate)}'.`,
      )
    }

    if (measure.aggregate !== 'count' && !measure.column)
      throw new SemanticError(`Measure '${measureKey}' is a ${measure.aggregate} and needs a column.`)

    return measure
  }

  /** Allowlisted columns safe to project in drill-through row previews. */
  drillThroughColumns(modelKey: string): string[] {
    const model = this.model(modelKey)
    if (model.drillThroughColumns && model.drillThroughColumns.length > 0)
      return [...model.drillThroughColumns]

    const cols: string[] = []
    const seen = new Set<string>()
    const add = (col: string | undefined) => {
      if (col && !seen.has(col)) {
        seen.add(col)
        cols.push(col)
      }
    }

    for (const col of Object.values(model.dimensions))
      add(col)
    for (const entry of Object.values(model.time))
      add(typeof entry === 'string' ? entry : entry.column)
    for (const m of Object.values(model.measures))
      add(m.column)

    return cols
  }

  /** The column a dimension names, checked against the allowlist. */
  dimension(modelKey: string, dimensionKey: string): string {
    const model = this.model(modelKey)
    const column = Object.hasOwn(model.dimensions, dimensionKey) ? model.dimensions[dimensionKey] : undefined

    if (!column) {
      throw new SemanticError(
        `'${modelKey}' has no dimension called '${dimensionKey}'. It has: ${Object.keys(model.dimensions).join(', ') || 'none'}.`,
      )
    }

    return column
  }

  /** The date column a time key names. */
  time(modelKey: string, timeKey: string): string {
    return this.timeInfo(modelKey, timeKey).column
  }

  /** The date column and timezone-awareness flag a time key names. */
  timeInfo(modelKey: string, timeKey: string): { column: string, tz: boolean } {
    const model = this.model(modelKey)
    const entry = Object.hasOwn(model.time, timeKey) ? model.time[timeKey] : undefined

    if (!entry) {
      throw new SemanticError(
        `'${modelKey}' has no time key called '${timeKey}'. It has: ${Object.keys(model.time).join(', ') || 'none'}.`,
      )
    }

    return normalizeTimeEntry(entry, `Time column '${timeKey}' on '${modelKey}'`)
  }

  /**
   * The path from one model to another, or a refusal.
   *
   * When `relationName` is supplied, resolves that explicit relation key and
   * verifies its table matches `toKey`. Otherwise matches an explicit relation
   * key whose table matches `toKey`, falling back to a unique table match and
   * refusing when multiple relations target the same table ambiguously.
   */
  relation(fromKey: string, toKey: string, relationName?: string): RelationDescription & { name: string } {
    const from = this.model(fromKey)
    const target = this.model(toKey)
    const relations = from.relations ?? {}

    if (relationName !== undefined) {
      if (!Object.hasOwn(relations, relationName)) {
        throw new SemanticError(
          `'${fromKey}' has no described relation called '${relationName}'.`,
        )
      }
      const explicit = relations[relationName]!
      if (explicit.table !== target.table) {
        throw new SemanticError(
          `Relation '${relationName}' on '${fromKey}' points to table '${explicit.table}', not '${target.table}' (${toKey}).`,
        )
      }
      return { ...explicit, name: relationName }
    }

    if (Object.hasOwn(relations, toKey) && relations[toKey]!.table === target.table)
      return { ...relations[toKey]!, name: toKey }

    const matches: Array<RelationDescription & { name: string }> = []
    for (const [name, relation] of Object.entries(relations)) {
      if (relation.table === target.table)
        matches.push({ ...relation, name })
    }

    if (matches.length === 1)
      return matches[0]!

    if (matches.length > 1) {
      throw new SemanticError(
        `'${fromKey}' has multiple relations to '${toKey}' (${matches.map(m => m.name).join(', ')}). Specify 'relation' explicitly.`,
      )
    }

    throw new SemanticError(
      `'${fromKey}' has no described relation to '${toKey}'. Describe one on '${fromKey}' if the two are meant to be joined.`,
    )
  }

  static grain(value: unknown): Grain {
    if (typeof value === 'string' && (GRAINS as readonly string[]).includes(value))
      return value as Grain

    throw new SemanticError(`'${String(value)}' is not a grain. Use one of: ${GRAINS.join(', ')}.`)
  }

  /** Everything the builder may offer, which is exactly what the compiler accepts. */
  choices(): {
    models: Array<{
      key: string
      table: string
      measures: string[]
      measureMeta: Record<string, { aggregate: MeasureDescription['aggregate'], unit?: MeasureDescription['unit'], formula?: boolean, filtered?: boolean }>
      dimensions: string[]
      time: string[]
      relations: Array<{ name: string, table: string, models: string[], fansOut: boolean }>
    }>
    grains: readonly Grain[]
    operators: readonly string[]
    presets: readonly DatePreset[]
  } {
    const tableToModels = new Map<string, string[]>()
    for (const key of this.keys()) {
      const table = this.model(key).table
      const list = tableToModels.get(table) ?? []
      list.push(key)
      tableToModels.set(table, list)
    }

    return {
      models: this.keys().map((key) => {
        const model = this.model(key)
        const measureMeta: Record<string, { aggregate: MeasureDescription['aggregate'], unit?: MeasureDescription['unit'], formula?: boolean, filtered?: boolean }> = {}
        for (const [mKey, measure] of Object.entries(model.measures)) {
          measureMeta[mKey] = {
            aggregate: measure.formula ? 'formula' : measure.aggregate,
            ...(measure.unit ? { unit: measure.unit } : {}),
            ...(measure.formula ? { formula: true } : {}),
            ...(measure.filter && measure.filter.length > 0 ? { filtered: true } : {}),
          }
        }
        const relations = Object.entries(model.relations ?? {}).map(([name, rel]) => ({
          name,
          table: rel.table,
          models: [...(tableToModels.get(rel.table) ?? [])],
          fansOut: Boolean(rel.fansOut),
        }))

        return {
          key,
          table: model.table,
          measures: Object.keys(model.measures),
          measureMeta,
          dimensions: Object.keys(model.dimensions),
          time: Object.keys(model.time),
          relations,
        }
      }),
      grains: GRAINS,
      operators: FILTER_OPERATORS,
      presets: DATE_PRESETS,
    }
  }
}

/**
 * A refusal, not a crash.
 *
 * Carried to the block it belongs to and rendered on its face. One question
 * nobody can answer is not a failed page, and a reader who sees an empty tile
 * with no reason assumes the week was quiet.
 */
export class SemanticError extends Error {
  readonly isRefusal = true
}
