import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  alignSeriesByTime,
  areaPath,
  compactMoney,
  formatAxisValue,
  groupedBars,
  linePath,
  plotArea,
  ticks,
} from '../../resources/functions/charts'

describe('Wave 4 chart math, alignment, and bundle improvements', () => {
  test('compactMoney / formatAxisValue prevents currency Y-axis clipping on large values', () => {
    expect(compactMoney(1_500_000, 'USD')).toBe('$1.5M')
    expect(compactMoney(-1_500_000, 'USD')).toBe('-$1.5M')
    expect(compactMoney(12_400, 'USD')).toBe('$12.4K')
    expect(compactMoney(500, 'USD')).toBe('$500.00')
    expect(formatAxisValue(2_500_000, 'currency', 'USD')).toBe('$2.5M')
  })

  test('mixed-sign plotArea + ticks anchor 0 cleanly without fractional step drift', () => {
    const res = {
      series: [{
        key: 'net',
        total: 99,
        points: [
          { t: '2026-08-01T00:00:00Z', value: -1 },
          { t: '2026-08-02T00:00:00Z', value: 100 },
        ],
      }],
    }
    const plot = plotArea(res)
    const grid = ticks(res, plot, 4)
    const values = grid.map(g => g.value)
    expect(values).toContain(0)
    expect(values.every(v => Number.isInteger(v))).toBeTrue()
    expect(plot.yMin).toBeLessThan(0)
    expect(plot.yMax).toBeGreaterThanOrEqual(100)
  })

  test('alignSeriesByTime aligns sparse multi-series dates so points stay on their true date', () => {
    const sparse = {
      series: [
        {
          key: 'us',
          total: 150,
          points: [
            { t: '2026-08-01T00:00:00Z', value: 100 },
            { t: '2026-08-02T00:00:00Z', value: 50 },
            { t: '2026-08-03T00:00:00Z', value: 0 },
          ],
        },
        {
          key: 'eu',
          total: 80,
          points: [
            { t: '2026-08-03T00:00:00Z', value: 80 },
          ],
        },
      ],
    }

    const aligned = alignSeriesByTime(sparse)
    expect(aligned.series[1]!.points.map(p => p.t)).toEqual([
      '2026-08-01T00:00:00Z',
      '2026-08-02T00:00:00Z',
      '2026-08-03T00:00:00Z',
    ])
    expect(Number.isNaN(aligned.series[1]!.points[0]!.value)).toBeTrue()
    expect(aligned.series[1]!.points[2]!.value).toBe(80)

    const plot = plotArea(aligned)
    const { rects } = groupedBars(sparse, plot)
    const euAug3 = rects.find(r => r.seriesKey === 'eu' && r.label === '2026-08-03T00:00:00Z')
    const usAug3 = rects.find(r => r.seriesKey === 'us' && r.label === '2026-08-03T00:00:00Z')
    expect(euAug3?.value).toBe(80)
    expect(euAug3!.x).toBeGreaterThan(usAug3!.x)
  })

  test('zero-dep monotone linePath and areaPath generate smooth cubic paths with NaN gaps', () => {
    const res = {
      series: [{
        key: 'orders',
        total: 60,
        points: [
          { t: '2026-08-01T00:00:00Z', value: 10 },
          { t: '2026-08-02T00:00:00Z', value: 30 },
          { t: '2026-08-03T00:00:00Z', value: 20 },
        ],
      }],
    }
    const plot = plotArea(res)
    const line = linePath(res.series[0]!, plot)
    const area = areaPath(res.series[0]!, plot)
    expect(line.startsWith('M')).toBeTrue()
    expect(line).toContain('C')
    expect(area.endsWith('Z')).toBeTrue()
  })

  test('built charts.js stays lean (<140KB across 10 elements + embed), includes keyboard/tooltip/embed runtime, and ships in Laravel dist', () => {
    const root = resolve(import.meta.dir, '../..')
    const js = readFileSync(resolve(root, 'public/reportshq/charts.js'), 'utf8')
    const laravelJs = readFileSync(resolve(root, 'packages/laravel/resources/dist/reportshq.js'), 'utf8')
    expect(Buffer.byteLength(js, 'utf8')).toBeLessThan(140_000)
    expect(js).toContain('__rhqChartsInteract')
    expect(js).toContain('rhq-chart-tooltip')
    expect(js).toContain('stacks-pivot-table')
    expect(js).toContain('stacks-combo-chart')
    expect(js).toContain('reportshq-report')
    expect(js).toContain('reportshqExportChart')
    expect(laravelJs).toBe(js)
  })
})
