import { describe, expect, it } from 'bun:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  bars,
  compact,
  DEFAULT_BOX,
  delta,
  donut,
  groupedBars,
  longDate,
  money,
  needsLegend,
  plotArea,
  seriesColor,
  shortDate,
  ticks,
  timeLabels,
} from '../../resources/functions/charts'

const ROOT = join(import.meta.dir, '..', '..')

function walk(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, acc)
    else acc.push(full)
  }
  return acc
}

describe('charts math and edge cases (resources/functions/charts.ts)', () => {
  it('formats zero delta cleanly without a leading plus or minus sign', () => {
    expect(delta(0)).toBe('0%')
    expect(delta(-0.0001)).toBe('0%')
    expect(delta(null)).toBe('-')
    expect(delta(Number.NaN)).toBe('-')
    expect(delta(0.1234)).toBe('+12.3%')
    expect(delta(-0.05)).toBe('-5%')
  })

  it('guards money() against non-finite numbers and invalid currency codes', () => {
    expect(money(Number.NaN, 'USD')).toBe('$0.00')
    expect(money(42.5, 'invalid')).toBe('$42.50')
    expect(money(1500, 'EUR')).toContain('1,500')
  })

  it('guards shortDate() and longDate() against invalid date strings without throwing', () => {
    expect(shortDate('not-a-date', 'day')).toBe('not-a-date')
    expect(longDate('not-a-date', 'day')).toBe('not-a-date')
    expect(shortDate('', 'day')).toBe('')
    expect(shortDate('2026-08-15T00:00:00Z', 'day')).toContain('Aug')
    expect(shortDate('2026-08-15T00:00:00Z', 'month')).toContain('Aug')
  })

  it('computes plotArea iteratively on 70k points and handles NaN and negative values', () => {
    const huge = Array.from({ length: 70_000 }, (_, i) => ({ t: `p${i}`, value: i === 50 ? Number.NaN : i }))
    const plot = plotArea({ series: [{ key: 'big', total: 1, points: huge }] })
    expect(plot.yMax).toBeGreaterThanOrEqual(70_000)
    expect(plot.yMin).toBe(0)

    const negPlot = plotArea({
      series: [{ key: 'net', total: -50, points: [{ t: 'a', value: -80 }, { t: 'b', value: 40 }] }],
    })
    expect(negPlot.yMin).toBe(-100)
    expect(negPlot.yMax).toBe(50)
    const grid = ticks({ series: [] }, negPlot)
    expect(grid[0]!.value).toBe(-100)
    expect(grid[grid.length - 1]!.value).toBe(50)
  })

  it('centers bar x-axis labels on bar slots and renders negative bars cleanly', () => {
    const result = {
      series: [{ key: 'net', total: 0, points: [{ t: '2026-08-01', value: -20 }, { t: '2026-08-02', value: 40 }] }],
    }
    const plot = plotArea(result, DEFAULT_BOX)
    const rects = bars(result, plot)
    const labels = timeLabels(result, plot, s => s, true)

    expect(rects).toHaveLength(2)
    expect(rects[0]!.height).toBeGreaterThan(0)
    expect(rects[1]!.height).toBeGreaterThan(0)
    // Label center matches bar center (x + width / 2)
    expect(Math.abs(labels[0]!.x - (rects[0]!.x + rects[0]!.width / 2))).toBeLessThan(1.5)
    expect(Math.abs(labels[1]!.x - (rects[1]!.x + rects[1]!.width / 2))).toBeLessThan(1.5)
  })

  it('filters zero/negative series in donut() and handles a single slice without gap artifacts', () => {
    const single = donut({
      series: [
        { key: 'Paid', total: 100, points: [] },
        { key: 'Zero', total: 0, points: [] },
        { key: 'Neg', total: -5, points: [] },
      ],
    })
    expect(single).toHaveLength(1)
    expect(single[0]!.key).toBe('Paid')
    expect(single[0]!.percent).toBe(1)
    expect(single[0]!.path).toContain('M')
  })

  it('defensively handles missing series arrays', () => {
    expect(needsLegend({} as any)).toBe(false)
    expect(compact(Number.POSITIVE_INFINITY)).toBe('0')
  })

  it('renders grouped bars for multi-series datasets and categorical bars without dropping series', () => {
    const multi = {
      series: [
        { key: 'Paid', total: 60, points: [{ t: '2026-08-01', value: 20 }, { t: '2026-08-02', value: 40 }] },
        { key: 'Refunded', total: 15, points: [{ t: '2026-08-01', value: 5 }, { t: '2026-08-02', value: 10 }] },
      ],
    }
    const plot = plotArea(multi, DEFAULT_BOX)
    const { rects, categorical: isCat } = groupedBars(multi, plot)
    expect(isCat).toBe(false)
    expect(rects).toHaveLength(4)
    expect(new Set(rects.map(r => r.seriesKey))).toEqual(new Set(['Paid', 'Refunded']))
    // Bars in the same bucket sit side by side without overlapping.
    const dayOne = rects.filter(r => r.label === '2026-08-01').sort((a, b) => a.x - b.x)
    expect(dayOne[0]!.x + dayOne[0]!.width).toBeLessThanOrEqual(dayOne[1]!.x + 0.01)

    // Categorical result (no points, only totals per series)
    const categorical = {
      series: [
        { key: 'Pro', total: 120, points: [] },
        { key: 'Hobby', total: 45, points: [] },
      ],
    }
    const catPlot = plotArea(categorical, DEFAULT_BOX)
    const catGrouped = groupedBars(categorical, catPlot)
    expect(catGrouped.categorical).toBe(true)
    expect(catGrouped.rects).toHaveLength(2)
    expect(catGrouped.rects.map(r => r.label)).toEqual(['Pro', 'Hobby'])
  })

  it('provides standalone hex fallbacks in seriesColor() for host apps without app tokens', () => {
    for (let i = 0; i < 6; i++) {
      const color = seriesColor(i)
      expect(color).toMatch(/^var\(--series-[1-6],\s*#[0-9a-f]{6}\)$/i)
    }
  })
})

describe('report builder script (resources/js/reportshq-builder.js)', () => {
  it('parses cleanly, uses mutable handled flag, separates timeDimensions, and sets --y', () => {
    const source = readFileSync(join(ROOT, 'resources/js/reportshq-builder.js'), 'utf8')
    // Must parse as valid JS without syntax errors
    expect(() => new Function(source)).not.toThrow()
    expect(source).not.toContain('const handled = true')
    expect(source).toContain('let handled = true')
    expect(source).toContain(`tile.style.setProperty('--y'`)
    expect(source).toContain('normalizeChoices')
    expect(source).toContain('timeDimensions')
  })
})

describe('user-visible copy invariants', () => {
  it('contains zero em-dashes across views, partials, emails, and marketing metadata', () => {
    const files = [
      ...walk(join(ROOT, 'resources/views')),
      ...walk(join(ROOT, 'resources/partials')),
      ...walk(join(ROOT, 'resources/emails')),
      join(ROOT, 'app/Marketing/pages.ts'),
    ]

    const offenders: string[] = []
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      if (text.includes('\u2014') || text.includes('\\u2014'))
        offenders.push(file.replace(`${ROOT}/`, ''))
    }

    expect(offenders).toEqual([])
  })
})
