import type { StoredBlock } from '@reportshq/stacks'
import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkReports } from '@reportshq/stacks'
import { getCompiler, queryCache, registry } from '../../app/Support/reports'
import { models, reports } from '../../config/reportshq'
import {
  DEFAULT_BOX,
  formatValue,
  goalLineY,
  percent,
  plotArea,
  sparklinePath,
  stackedAreaPaths,
  stackedBars,
} from '../../resources/functions/charts'

const root = join(import.meta.dir, '..', '..')

describe('Metabase-parity chart math helpers', () => {
  it('formats percent values consistently', () => {
    expect(percent(0.425)).toBe('42.5%')
    expect(percent(0.5)).toBe('50%')
    expect(formatValue(0.25, 'percent')).toBe('25%')
  })

  it('computes stacked bar geometry in absolute and 100% normalized modes', () => {
    const result = {
      series: [
        { key: 'Pro', total: 80, points: [{ t: '2026-01-01', value: 30 }, { t: '2026-01-02', value: 50 }] },
        { key: 'Free', total: 120, points: [{ t: '2026-01-01', value: 70 }, { t: '2026-01-02', value: 50 }] },
      ],
    }

    const abs = stackedBars(result, DEFAULT_BOX, false)
    expect(abs.rects.length).toBe(4)
    expect(abs.plot.yMax).toBeGreaterThanOrEqual(100)

    const pct = stackedBars(result, DEFAULT_BOX, true)
    expect(pct.rects.length).toBe(4)
    const janPro = pct.rects.find(r => r.label === '2026-01-01' && r.seriesKey === 'Pro')!
    expect(Math.round(janPro.value * 100)).toBe(30)
  })

  it('computes stacked area paths, sparkline path, and goal line y', () => {
    const result = {
      series: [
        { key: 'A', total: 30, points: [{ t: '2026-01-01', value: 10 }, { t: '2026-01-02', value: 20 }] },
        { key: 'B', total: 20, points: [{ t: '2026-01-01', value: 5 }, { t: '2026-01-02', value: 15 }] },
      ],
    }
    const area = stackedAreaPaths(result, DEFAULT_BOX)
    expect(area.bands.length).toBe(2)
    expect(area.bands[0]!.fill).toContain('M')
    expect(area.bands[0]!.line).toContain('M')

    const spark = sparklinePath({
      key: 'KPI',
      total: 76,
      points: [
        { t: '2026-01-01', value: 10 },
        { t: '2026-01-02', value: 14 },
        { t: '2026-01-03', value: 12 },
        { t: '2026-01-04', value: 18 },
        { t: '2026-01-05', value: 22 },
      ],
    })
    expect(spark).toContain('M')
    expect(spark).toContain('L')

    const plot = plotArea({
      series: [{ key: 'S', total: 100, points: [{ t: '2026-01-01', value: 0 }, { t: '2026-01-02', value: 100 }] }],
    })
    const goal = goalLineY(50, plot)
    expect(goal).not.toBeNull()
    expect(goal!).toBeGreaterThan(plot.box.top)
    expect(goal!).toBeLessThan(plot.box.height - plot.box.bottom)
  })
})

describe('app dogfood reports and schema check', () => {
  it('passes static checkReports verification with zero issues', async () => {
    const result = await checkReports({
      registry,
      compiler: getCompiler(),
      reports: reports.map(r => ({
        slug: r.slug,
        name: r.name,
        blocks: r.blocks as StoredBlock[],
      })),
    })

    expect(result.ok).toBe(true)
    expect(result.issues).toEqual([])
    expect(result.checkedModels).toBeGreaterThan(0)
    expect(result.checkedReports).toBeGreaterThan(0)
    expect(result.checkedBlocks).toBeGreaterThan(0)
  })

  it('keeps drillThroughColumns free of PII and wires queryCache', () => {
    const cols = models.user.drillThroughColumns ?? []
    expect(cols).toEqual(['id', 'plan', 'created_at'])
    expect(cols).not.toContain('email')
    expect(cols).not.toContain('password')
    expect(typeof queryCache.get).toBe('function')
    expect(typeof queryCache.set).toBe('function')
  })

  it('declares dashboard filters on the accounts report', () => {
    const accounts = reports.find(r => r.slug === 'accounts')!
    expect(accounts.filters?.some(f => f.key === 'plan')).toBe(true)
  })
})

describe('builder controls and comparison copy hygiene', () => {
  it('wires all extended query controls in reportshq-builder.js', () => {
    const js = readFileSync(join(root, 'resources/js/reportshq-builder.js'), 'utf8')
    for (const id of [
      'rhq-dimension2',
      'rhq-sort',
      'rhq-limit',
      'rhq-other',
      'rhq-cumulative',
      'rhq-rolling',
      'rhq-goal',
      'rhq-goal-label',
    ]) {
      expect(js).toContain(id)
    }
    expect(js).toContain('percent')
    expect(js).toContain('secondaryDimension')
  })

  it('keeps compare/metabase.stx free of em-dashes and en-dashes', () => {
    const source = readFileSync(join(root, 'resources/views/compare/metabase.stx'), 'utf8')
    expect(source).not.toContain('\u2014')
    expect(source).not.toContain('\u2013')
  })
})
