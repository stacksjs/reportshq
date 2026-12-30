import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Wide tables and their sort headers have to work without a mouse (#65). A
// scroll box is only reachable by keyboard when it can take focus, and a th
// with a click handler is not a control at all; the label inside it is a
// button so Tab reaches it and Enter or Space sorts.
const ROOT = join(import.meta.dir, '../..')
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8')
const table = read('resources/components/charts/TableChart.stx')
const pivot = read('resources/components/charts/PivotTable.stx')
const css = read('resources/components/charts/charts.css')

function scrollBoxes(src: string): string[] {
  return src.match(/<div class="overflow-auto h-full[^"]*"[^>]*>/g) ?? []
}

describe('keyboard access to report tables (#65)', () => {
  it('makes every table scroll box a focusable, labelled region', () => {
    const boxes = [...scrollBoxes(table), ...scrollBoxes(pivot)]
    expect(boxes).toHaveLength(3)
    for (const box of boxes) {
      expect(box).toContain('rhq-table-scroll')
      expect(box).toContain('tabindex="0"')
      expect(box).toContain('role="region"')
      expect(box).toMatch(/aria-label="\{\{ title \|\| [^}]+ \}\}, scrollable table"/)
    }
  })

  it('puts a native button inside every sortable header', () => {
    const headers = table.match(/<th [^>]*data-sort-col[^>]*>[\s\S]*?<\/th>/g) ?? []
    expect(headers).toHaveLength(5)
    for (const th of headers)
      expect(th).toMatch(/^<th [^>]*><button type="button" class="rhq-sort-btn">[\s\S]+<\/button><\/th>$/)
  })

  it('eases the sort button, rings it and the scroll box on keyboard focus, and stills it for reduced motion', () => {
    expect(css).toMatch(/\.rhq-sort-btn \{[^}]*transition: color 150ms ease-in-out, box-shadow 150ms ease-in-out;/)
    expect(css).toMatch(/\.rhq-sort-btn:focus-visible,\s*\.rhq-table-scroll:focus-visible \{[^}]*outline: 2px solid var\(--rhq-accent\)/)
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.rhq-sort-btn \{\s*transition: none;/)
  })

  it('draws the sort arrow beside the label, on the button', () => {
    expect(css).toContain('.rhq-th-sort[aria-sort="ascending"] > .rhq-sort-btn::after')
    expect(css).toContain('.rhq-th-sort[aria-sort="descending"] > .rhq-sort-btn::after')
    expect(css).not.toMatch(/\.rhq-th-sort\[aria-sort="(ascending|descending)"\]::after/)
  })

  it('ships the same markup and styles in the Laravel bundle', () => {
    const bundle = read('packages/laravel/resources/dist/reportshq.js')
    const bundleCss = read('packages/laravel/resources/dist/reportshq-components.css')
    expect(bundle).toContain('class="rhq-sort-btn"')
    expect(bundle).toContain('rhq-table-scroll" tabindex="0" role="region"')
    expect(bundleCss).toContain('.rhq-sort-btn')
  })
})
