import type { Grain, MeasureDescription, ModelDescription, RelationDescription, TimeColumnDescription } from './types'
import { AGGREGATES, GRAINS } from './types'

const IDENTIFIER_RE = /^[A-Za-z_][\w$]*$/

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
    if (typeof key !== 'string' || !key.trim())
      throw new SemanticError('Model key must be a non-empty string.')

    assertTableIdentifier(description?.table, `Table for '${key}'`)

    const measures: Record<string, MeasureDescription> = {}
    for (const [measureKey, measure] of Object.entries(description.measures ?? {})) {
      if (!(AGGREGATES as readonly string[]).includes(measure.aggregate)) {
        throw new SemanticError(
          `Measure '${measureKey}' on '${key}' has unknown aggregate '${String(measure.aggregate)}'. Use one of: ${AGGREGATES.join(', ')}.`,
        )
      }
      if (measure.column !== undefined)
        assertColumnIdentifier(measure.column, `Column for measure '${measureKey}' on '${key}'`)
      measures[measureKey] = { ...measure }
    }

    const dimensions: Record<string, string> = {}
    for (const [dimKey, col] of Object.entries(description.dimensions ?? {}))
      dimensions[dimKey] = assertColumnIdentifier(col, `Dimension '${dimKey}' on '${key}'`)

    const time: Record<string, TimeColumnDescription> = {}
    for (const [timeKey, entry] of Object.entries(description.time ?? {})) {
      const normalized = normalizeTimeEntry(entry, `Time column '${timeKey}' on '${key}'`)
      time[timeKey] = typeof entry === 'string' ? normalized.column : normalized
    }

    let relations: Record<string, RelationDescription> | undefined
    if (description.relations) {
      relations = {}
      for (const [relKey, rel] of Object.entries(description.relations)) {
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

    this.models.set(key, {
      table: description.table,
      measures,
      dimensions,
      time,
      ...(relations ? { relations } : {}),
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

  measure(modelKey: string, measureKey: string): MeasureDescription {
    const model = this.model(modelKey)
    const measure = Object.hasOwn(model.measures, measureKey) ? model.measures[measureKey] : undefined

    if (!measure) {
      throw new SemanticError(
        `'${modelKey}' has no measure called '${measureKey}'. It has: ${Object.keys(model.measures).join(', ') || 'none'}.`,
      )
    }

    if (!(AGGREGATES as readonly string[]).includes(measure.aggregate)) {
      throw new SemanticError(
        `Measure '${measureKey}' on '${modelKey}' has unknown aggregate '${String(measure.aggregate)}'.`,
      )
    }

    if (measure.aggregate !== 'count' && !measure.column)
      throw new SemanticError(`Measure '${measureKey}' is a ${measure.aggregate} and needs a column.`)

    return measure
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
   * key whose table matches `toKey`, falling back to table match.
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

    for (const [name, relation] of Object.entries(relations)) {
      if (relation.table === target.table)
        return { ...relation, name }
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
    models: Array<{ key: string, measures: string[], dimensions: string[], time: string[] }>
    grains: readonly Grain[]
  } {
    return {
      models: this.keys().map((key) => {
        const model = this.model(key)

        return {
          key,
          measures: Object.keys(model.measures),
          dimensions: Object.keys(model.dimensions),
          time: Object.keys(model.time),
        }
      }),
      grains: GRAINS,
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
