import type { BlockKind, BlockQuery } from './types'
import type { Compiler } from './compiler'
import { Registry, SemanticError } from './semantic'
import { DATE_PRESETS, FILTER_OPERATORS, GRAINS } from './types'

export interface AiQueryProposal {
  kind: BlockKind
  title?: string
  query: BlockQuery
}

const VALID_KINDS = new Set<string>([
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
])

/**
 * Produce a compact, structured schema prompt describing ONLY what the semantic
 * allowlist permits. Zero SQL, zero unallowlisted columns, zero PII.
 */
export function describeRegistryForPrompt(registry: Registry): string {
  const choices = registry.choices()
  const lines: string[] = [
    'You generate ReportsHQ semantic BlockQuery JSON objects (NEVER SQL).',
    'Return ONLY a JSON object with shape: {"kind": "...", "title": "...", "query": { ... }}.',
    `Allowed kinds: ${[...VALID_KINDS].join(', ')}`,
    `Allowed grains: ${GRAINS.join(', ')}`,
    `Allowed date presets: ${DATE_PRESETS.join(', ')}`,
    `Allowed filter operators: ${FILTER_OPERATORS.join(', ')}`,
    'Available models (strict allowlist):',
  ]

  for (const model of choices.models) {
    const measures = model.measures.map((m) => {
      const meta = model.measureMeta[m]
      const tags: string[] = []
      if (meta?.aggregate) tags.push(meta.aggregate)
      if (meta?.unit) tags.push(meta.unit)
      if (meta?.filtered) tags.push('filtered')
      return `${m}(${tags.join(',')})`
    }).join(', ')
    const rels = model.relations
      .filter(r => !r.fansOut)
      .map(r => `${r.name}->${r.models.join('|') || r.table}`)
      .join(', ')
    lines.push(
      `- model "${model.key}": measures=[${measures}] dimensions=[${model.dimensions.join(', ')}] time=[${model.time.join(', ')}]${rels ? ` relations=[${rels}]` : ''}`,
    )
  }

  return lines.join('\n')
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim()
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed)
  const candidate = fence ? fence[1]!.trim() : trimmed
  try {
    return JSON.parse(candidate)
  }
  catch {
    const firstBrace = candidate.indexOf('{')
    const lastBrace = candidate.lastIndexOf('}')
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1))
      }
      catch {
        // Fall through to structured error.
      }
    }
    throw new SemanticError('AI response did not contain a valid JSON query object.')
  }
}

/**
 * Parse raw LLM output into a strictly validated `AiQueryProposal`.
 *
 * Every model, measure, dimension, time column, relation, fan-out constraint,
 * grain, operator, and date bound is enforced by `Registry` + `Compiler` so
 * hallucinated columns or SQL injection cannot pass.
 */
export function parseAndValidateAiQuery(
  rawResponse: string,
  registry: Registry,
  compiler?: Compiler,
  timezone = 'UTC',
): AiQueryProposal {
  const parsed = extractJsonObject(rawResponse)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    throw new SemanticError('AI response must be a JSON object.')

  const record = parsed as Record<string, unknown>
  const queryCandidate = (record.query && typeof record.query === 'object' && !Array.isArray(record.query)
    ? record.query
    : record) as Record<string, unknown>

  const kindRaw = typeof record.kind === 'string' ? record.kind.trim() : 'bar'
  if (!VALID_KINDS.has(kindRaw))
    throw new SemanticError(`AI proposed unsupported block kind '${kindRaw}'.`)

  if (typeof queryCandidate.model !== 'string' || typeof queryCandidate.measure !== 'string')
    throw new SemanticError('AI query must include string model and measure keys.')

  // Whitelist only known BlockQuery keys (strip any hallucinated raw SQL fields).
  const query: BlockQuery = {
    model: queryCandidate.model,
    measure: queryCandidate.measure,
    ...(Array.isArray(queryCandidate.measures)
      ? { measures: queryCandidate.measures.filter((m): m is string => typeof m === 'string') }
      : {}),
    ...(queryCandidate.dimension && typeof queryCandidate.dimension === 'object'
      ? { dimension: queryCandidate.dimension as BlockQuery['dimension'] }
      : {}),
    ...(queryCandidate.secondaryDimension && typeof queryCandidate.secondaryDimension === 'object'
      ? { secondaryDimension: queryCandidate.secondaryDimension as BlockQuery['secondaryDimension'] }
      : {}),
    ...(queryCandidate.time && typeof queryCandidate.time === 'object'
      ? { time: queryCandidate.time as BlockQuery['time'] }
      : {}),
    ...(typeof queryCandidate.grain === 'string' ? { grain: Registry.grain(queryCandidate.grain) } : {}),
    ...(typeof queryCandidate.from === 'string' ? { from: queryCandidate.from } : {}),
    ...(typeof queryCandidate.to === 'string' ? { to: queryCandidate.to } : {}),
    ...(typeof queryCandidate.preset === 'string' && (DATE_PRESETS as readonly string[]).includes(queryCandidate.preset)
      ? { preset: queryCandidate.preset as BlockQuery['preset'] }
      : {}),
    ...(Array.isArray(queryCandidate.filters) ? { filters: queryCandidate.filters as BlockQuery['filters'] } : {}),
    ...(typeof queryCandidate.limit === 'number' && Number.isFinite(queryCandidate.limit)
      ? { limit: Math.max(1, Math.min(500, Math.floor(queryCandidate.limit))) }
      : {}),
    ...(typeof queryCandidate.sort === 'string' ? { sort: queryCandidate.sort as BlockQuery['sort'] } : {}),
    ...(typeof queryCandidate.otherBucket === 'boolean' ? { otherBucket: queryCandidate.otherBucket } : {}),
    ...(typeof queryCandidate.cumulative === 'boolean' ? { cumulative: queryCandidate.cumulative } : {}),
    ...(typeof queryCandidate.rollingWindow === 'number' && Number.isFinite(queryCandidate.rollingWindow)
      ? { rollingWindow: Math.max(2, Math.min(90, Math.floor(queryCandidate.rollingWindow))) }
      : {}),
    ...(queryCandidate.compare === true || queryCandidate.compare === 'previous' || queryCandidate.compare === 'yoy' || queryCandidate.compare === 'mom'
      ? { compare: queryCandidate.compare }
      : {}),
  }

  if (compiler) {
    compiler.validate(query, timezone)
  }
  else {
    registry.model(query.model)
    registry.measure(query.model, query.measure)
    if (query.time)
      registry.timeInfo(query.model, query.time.key)
    if (query.dimension)
      registry.dimension(query.dimension.model ?? query.model, query.dimension.key)
  }

  return {
    kind: kindRaw as BlockKind,
    ...(typeof record.title === 'string' && record.title.trim() ? { title: record.title.trim().slice(0, 120) } : {}),
    query,
  }
}
