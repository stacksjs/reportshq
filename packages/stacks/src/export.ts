import type { RenderedBlock } from './types'

/**
 * A report, as a spreadsheet (CSV and OOXML XLSX).
 *
 * A CSV stays long so a pivot can read it directly. A block that would not run
 * contributes a row carrying its refusal message rather than leaving a silent gap.
 * Empty blocks also emit a placeholder row so every block in a report stays visible.
 */
export const HEADINGS = ['Block', 'Point', 'Series', 'Value'] as const

const LABELS: Record<string, string> = {
  big_number: 'Big number',
  line: 'Line',
  area: 'Area',
  area_stacked: 'Stacked area',
  bar: 'Bar',
  bar_stacked: 'Stacked bar',
  bar_stacked_100: '100% stacked bar',
  donut: 'Donut',
  table: 'Table',
  pivot: 'Pivot',
  combo: 'Combo',
  funnel: 'Funnel',
  heatmap: 'Heatmap',
  note: 'Note',
}

export function toRows(blocks: RenderedBlock[]): Array<Array<string | number>> {
  const rows: Array<Array<string | number>> = []

  for (const block of blocks ?? []) {
    if (!block || typeof block !== 'object')
      continue
    const fallback = Object.hasOwn(LABELS, block.kind) ? LABELS[block.kind]! : 'Block'
    const title = block.title || fallback

    if (block.error) {
      rows.push([title, 'error', block.error, ''])
      continue
    }

    // A note has no numbers. Leave the Value cell blank so spreadsheet
    // AVERAGE/MIN formulas are not skewed by artificial zeroes.
    if (block.kind === 'note') {
      rows.push([title, '', block.body ?? '', ''])
      continue
    }

    let emitted = 0
    for (const series of block.series ?? []) {
      for (const point of series?.points ?? []) {
        const value = typeof point.value === 'number' && Number.isFinite(point.value) ? point.value : 0
        rows.push([title, point.t, series.key, value])
        emitted++
      }
    }

    if (emitted === 0)
      rows.push([title, '', '(no data)', ''])
  }

  return rows
}

export function csv(blocks: RenderedBlock[]): string {
  const lines = [HEADINGS.join(',')]

  for (const row of toRows(blocks))
    lines.push(row.map(cell).join(','))

  return `${lines.join('\n')}\n`
}

/**
 * Build a zero-dependency standards-compliant OOXML `.xlsx` workbook from rendered blocks.
 * Neutralizes spreadsheet formula triggers on string cells identically to `csv()`.
 */
export function xlsx(blocks: RenderedBlock[], sheetTitle = 'Report'): Uint8Array {
  const safeSheet = sanitizeSheetName(sheetTitle)
  const rows = toRows(blocks)
  const xmlRows: string[] = []

  const encodeRow = (rowIdx: number, cells: ReadonlyArray<string | number>): string => {
    const parts: string[] = []
    for (let colIdx = 0; colIdx < cells.length; colIdx++) {
      const ref = `${columnLetters(colIdx)}${rowIdx}`
      const val = cells[colIdx]!
      if (typeof val === 'number') {
        const safeNum = Number.isFinite(val) ? val : 0
        parts.push(`<c r="${ref}"><v>${safeNum}</v></c>`)
      }
      else {
        const safeText = escapeXml(neutralizeFormula(String(val)))
        parts.push(`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${safeText}</t></is></c>`)
      }
    }
    return `<row r="${rowIdx}">${parts.join('')}</row>`
  }

  xmlRows.push(encodeRow(1, HEADINGS))
  for (let i = 0; i < rows.length; i++)
    xmlRows.push(encodeRow(i + 2, rows[i]!))

  const sheetXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    `<sheetData>${xmlRows.join('')}</sheetData>`,
    '</worksheet>',
  ].join('')

  const workbookXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    `<sheets><sheet name="${escapeXml(safeSheet)}" sheetId="1" r:id="rId1"/></sheets>`,
    '</workbook>',
  ].join('')

  const workbookRelsXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>',
    '</Relationships>',
  ].join('')

  const rootRelsXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>',
    '</Relationships>',
  ].join('')

  const contentTypesXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>',
    '</Types>',
  ].join('')

  return buildZip([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: rootRelsXml },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
    { name: 'xl/worksheets/sheet1.xml', content: sheetXml },
  ])
}

/** A safe, predictable filename for downloads (strips accents cleanly via NFKD). */
export function filename(name: string, format: string, at: Date = new Date()): string {
  const safeName = typeof name === 'string' ? name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '') : ''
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

function neutralizeFormula(raw: string): string {
  return /^(?:\s*[=+\-@]|[\t\r\n])/.test(raw) ? `'${raw}` : raw
}

/**
 * Neutralize spreadsheet formula triggers on strings (preventing CSV/DDE
 * injection in Excel/Sheets/Calc) and quote RFC 4180 special characters.
 */
function cell(value: string | number): string {
  if (typeof value === 'number')
    return Number.isFinite(value) ? String(value) : '0'

  const text = neutralizeFormula(String(value))
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function sanitizeSheetName(raw: string): string {
  // Strip XML control chars and Excel forbidden sheet-name punctuation, cap to 31 chars,
  // trim leading/trailing apostrophes after truncation, and guard Excel's reserved "History" name.
  const cleaned = String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\\/?*[\]:]/g, '')
    .trim()
    .slice(0, 31)
    .replace(/^'+|'+$/g, '')
    .trim()
  if (!cleaned)
    return 'Report'
  if (cleaned.toLowerCase() === 'history')
    return 'History Report'
  return cleaned
}

function columnLetters(index: number): string {
  let n = index + 1
  let out = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    out = String.fromCharCode(65 + rem) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

function escapeXml(value: string): string {
  return value
    // Strip illegal XML 1.0 control characters (keep tab, LF, CR).
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++)
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1)
    table[i] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let crc = 0xFFFFFFFF
  for (let i = 0; i < bytes.length; i++)
    crc = CRC32_TABLE[(crc ^ bytes[i]!) & 0xFF]! ^ (crc >>> 8)
  return (crc ^ 0xFFFFFFFF) >>> 0
}

function buildZip(entries: Array<{ name: string, content: string }>): Uint8Array {
  const encoder = new TextEncoder()
  const localParts: Uint8Array[] = []
  const centralParts: Uint8Array[] = []
  let offset = 0

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name)
    const dataBytes = encoder.encode(entry.content)
    const checksum = crc32(dataBytes)

    const local = new Uint8Array(30 + nameBytes.length + dataBytes.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034B50, true) // Local file header signature
    lv.setUint16(4, 20, true) // Version needed (2.0)
    lv.setUint16(6, 0x0800, true) // UTF-8 filename flag
    lv.setUint16(8, 0, true) // Compression: store
    lv.setUint16(10, 0, true) // Mod time
    lv.setUint16(12, 0x0021, true) // Mod date (1980-01-01)
    lv.setUint32(14, checksum, true)
    lv.setUint32(18, dataBytes.length, true)
    lv.setUint32(22, dataBytes.length, true)
    lv.setUint16(26, nameBytes.length, true)
    lv.setUint16(28, 0, true)
    local.set(nameBytes, 30)
    local.set(dataBytes, 30 + nameBytes.length)
    localParts.push(local)

    const central = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014B50, true) // Central directory signature
    cv.setUint16(4, 20, true) // Version made by
    cv.setUint16(6, 20, true) // Version needed
    cv.setUint16(8, 0x0800, true) // UTF-8 flag
    cv.setUint16(10, 0, true) // Compression: store
    cv.setUint16(12, 0, true) // Mod time
    cv.setUint16(14, 0x0021, true) // Mod date
    cv.setUint32(16, checksum, true)
    cv.setUint32(20, dataBytes.length, true)
    cv.setUint32(24, dataBytes.length, true)
    cv.setUint16(28, nameBytes.length, true)
    cv.setUint16(30, 0, true)
    cv.setUint16(32, 0, true)
    cv.setUint16(34, 0, true)
    cv.setUint16(36, 0, true)
    cv.setUint32(38, 0, true)
    cv.setUint32(42, offset, true)
    central.set(nameBytes, 46)
    centralParts.push(central)

    offset += local.length
  }

  let centralSize = 0
  for (const part of centralParts)
    centralSize += part.length

  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  ev.setUint32(0, 0x06054B50, true) // End of central directory signature
  ev.setUint16(4, 0, true)
  ev.setUint16(6, 0, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)
  ev.setUint16(20, 0, true)

  const out = new Uint8Array(offset + centralSize + eocd.length)
  let pos = 0
  for (const part of localParts) {
    out.set(part, pos)
    pos += part.length
  }
  for (const part of centralParts) {
    out.set(part, pos)
    pos += part.length
  }
  out.set(eocd, pos)
  return out
}
