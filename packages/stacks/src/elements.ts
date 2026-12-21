import type { RenderedBlock } from './types'

const TAGS: Record<string, string> = {
  big_number: 'stacks-big-number',
  line: 'stacks-line-chart',
  area: 'stacks-line-chart',
  area_stacked: 'stacks-line-chart',
  bar: 'stacks-bar-chart',
  bar_stacked: 'stacks-bar-chart',
  bar_stacked_100: 'stacks-bar-chart',
  donut: 'stacks-donut-chart',
  table: 'stacks-table-chart',
  pivot: 'stacks-pivot-table',
  combo: 'stacks-combo-chart',
  funnel: 'stacks-funnel-chart',
  heatmap: 'stacks-heatmap-chart',
  note: 'stacks-text-block',
}

export function tagFor(kind: string): string {
  return Object.hasOwn(TAGS, kind) ? TAGS[kind]! : 'stacks-text-block'
}

export function elementHtml(block: RenderedBlock): string {
  if (block.error) {
    const title = block.title ? `<figcaption class="rhq-refusal-title">${escapeHtml(block.title)}</figcaption>` : ''
    return `<figure class="rhq-error" role="status">${title}<p class="rhq-refusal-body">${escapeHtml(block.error)}</p></figure>`
  }

  const tag = tagFor(block.kind)
  const attributes: Record<string, string> = {}

  if (block.id !== undefined)
    attributes['data-block-id'] = String(block.id)

  // Text blocks (`note`) only consume `title` and `body`; omit the unused JSON
  // `result` attribute so markup stays lean and never duplicates note prose.
  if (block.kind !== 'note') {
    const payload = {
      kind: block.kind,
      title: block.title,
      body: block.body,
      series: block.series,
      total: block.total,
      grain: block.grain,
      comparison: block.comparison ?? null,
      ...(block.goal ? { goal: block.goal } : {}),
      ...(block.mode ? { mode: block.mode } : {}),
      ...(block.thresholds ? { thresholds: block.thresholds } : {}),
      ...(block.columns ? { columns: block.columns } : {}),
      ...(block.tableRows ? { tableRows: block.tableRows } : {}),
      ...(block.pivot ? { pivot: block.pivot } : {}),
      ...(block.queryMeta ? { queryMeta: block.queryMeta } : {}),
      error: block.error,
    }
    attributes.result = JSON.stringify(payload)
  }

  if (block.kind === 'area')
    attributes.variant = 'area'
  else if (block.kind === 'area_stacked')
    attributes.variant = 'area_stacked'
  else if (block.kind === 'bar_stacked')
    attributes.variant = 'stacked'
  else if (block.kind === 'bar_stacked_100')
    attributes.variant = 'stacked_100'

  if (block.title)
    attributes.title = block.title

  if (block.body)
    attributes.body = block.body

  if (block.unit)
    attributes.unit = block.unit

  if (block.currency)
    attributes.currency = block.currency

  if (block.invert)
    attributes.invert = 'true'

  if (block.mode)
    attributes.mode = block.mode

  const rendered = Object.entries(attributes)
    .map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`)
    .join('')

  return `<${tag}${rendered}></${tag}>`
}

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function escapeHtml(value: string): string {
  return escapeAttribute(value)
}
