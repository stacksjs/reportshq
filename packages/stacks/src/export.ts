import type { RenderedBlock } from './types'

/**
 * A report, as a spreadsheet.
 *
 * A CSV stays long so a pivot can read it directly. A block that would not run
 * contributes a row carrying its refusal message rather than leaving a silent gap.
 */
export const HEADINGS = ['Block', 'Point', 'Series', 'Value'] as const

const LABELS: Record<string, string> = {
  big_number: 'Big number',
  line: 'Line',
  area: 'Area',
  bar: 'Bar',
  donut: 'Donut',
  table: 'Table',
  funnel: 'Funnel',
  heatmap: 'Heatmap',
  note: 'Note',
}

export function toRows(blocks: RenderedBlock[]): Array<Array<string | number>> {
  const rows: Array<Array<string | number>> = []

  for (const block of blocks) {
    const fallback = Object.hasOwn(LABELS, block.kind) ? LABELS[block.kind]! : 'Block'
    const title = block.title || fallback

    if (block.error) {
      rows.push([title, 'error', block.error, 0])
      continue
    }

    // A note has no numbers. Its prose stays in the Series column so the Value
    // column remains strictly numeric for spreadsheet formulas.
    if (block.kind === 'note') {
      rows.push([title, '', block.body ?? '', 0])
      continue
    }

    for (const series of block.series) {
      for (const point of series.points)
        rows.push([title, point.t, series.key, point.value])
    }
  }

  return rows
}

export function csv(blocks: RenderedBlock[]): string {
  const lines = [HEADINGS.join(',')]

  for (const row of toRows(blocks))
    lines.push(row.map(cell).join(','))

  return `${lines.join('\n')}\n`
}

/** A safe, predictable filename for downloads. */
export function filename(name: string, format: string, at: Date = new Date()): string {
  const safeName = typeof name === 'string' ? name : ''
  const slug = safeName
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')

  const safeFormat = typeof format === 'string' ? format : 'csv'
  const ext = safeFormat.toLowerCase().replace(/[^a-z0-9]/g, '') || 'csv'
  const date = at instanceof Date && !Number.isNaN(at.getTime()) ? at : new Date()

  return `${slug || 'report'}-${date.toISOString().slice(0, 10)}.${ext}`
}

/**
 * Neutralize spreadsheet formula triggers on strings (preventing CSV/DDE
 * injection in Excel/Sheets/Calc) and quote RFC 4180 special characters.
 */
function cell(value: string | number): string {
  if (typeof value === 'number')
    return Number.isFinite(value) ? String(value) : '0'

  const raw = String(value)
  const text = /^(?:\s*[=+\-@]|[\t\r\n])/.test(raw) ? `'${raw}` : raw

  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}
