/**
 * Turning engine results into the geometry a chart draws.
 *
 * Server-side on purpose. A share page has to render a real chart with no
 * JavaScript at all, a scheduled email has to render one with no browser, and
 * the app should paint a report before it hydrates. So the SVG is built here
 * from the same `EngineResult` every surface already has, and the client only
 * adds hover.
 *
 * Geometry comes from `@ts-charts/*`, our own D3 rewrite. Colour does not: it
 * comes from the CSS custom properties, so a chart follows the theme without
 * being re-rendered, and the legend swatch and the mark can never disagree.
 *
 * The umbrella `ts-charts` package is documented as the install but is not on
 * npm (the subpackages are), so the imports below are per-package. Worth fixing
 * upstream; it is also the better import either way.
 */
/*
 * The shapes a chart draws, declared here rather than imported.
 *
 * They used to come from the hosted engine, which is gone. Owning them makes
 * this file self-contained, which it has to be: it ships inside the component
 * bundle to applications that have never heard of that engine and describe
 * their own data. The JSON API answers in exactly this shape.
 */
export interface Point { t: string, value: number }
/** A series always carries its own total: every consumer needs it and the
 * alternative is each of them re-summing the points. */
export interface Series { key: string, total: number, points: Point[] }
export interface EngineResult {
  series: Series[]
  total?: number
  grain?: string
  comparison?: { change: number | null } | null
}
import { format } from '@ts-charts/format'
import { scaleLinear } from '@ts-charts/scale'
import { area, curveMonotoneX, line } from '@ts-charts/shape'

/** How many categorical slots exist before the tail folds into Other. */
export const SERIES_SLOTS = 5

export interface Box {
  width: number
  height: number
  top: number
  right: number
  bottom: number
  left: number
}

/**
 * Room for the axes, and no more.
 *
 * Left is wider than it looks because a y-axis label is right-aligned against
 * the plot; bottom fits one line of tick text. These are the only two places a
 * chart is allowed to spend space on chrome.
 */
export const DEFAULT_BOX: Box = { width: 720, height: 260, top: 12, right: 24, bottom: 26, left: 52 }

export interface PlotArea {
  x: (value: number) => number
  y: (value: number) => number
  /** The bottom of the y domain (0 for non-negative series, negative floor when data goes below zero). */
  yMin: number
  /**
   * The top of the y domain, carried explicitly.
   *
   * `@ts-charts/scale` types its scales loosely (a scale is a callable whose
   * `.domain()` is not on the type), so reading it back would need a cast at
   * every use. Passing it forward is one field and no casts.
   */
  yMax: number
  innerWidth: number
  innerHeight: number
  box: Box
}

/**
 * The series colour for a slot, as a CSS variable reference.
 *
 * Never a hex literal: the value has to change with the theme, and a chart that
 * baked one would be wrong the moment someone switched. `Other` is neutral,
 * because a folded tail is not an identity and colouring it makes it compete
 * with the categories it is hiding.
 */
const SERIES_FALLBACKS = ['#6860f2', '#128c7e', '#d97706', '#b8336a', '#0284c7'] as const

export function seriesColor(index: number, key?: string): string {
  if (key === 'Other')
    return 'var(--series-other, #8a8f9c)'

  const slot = ((index % SERIES_SLOTS) + SERIES_SLOTS) % SERIES_SLOTS
  return `var(--series-${slot + 1}, ${SERIES_FALLBACKS[slot]})`
}

/** Numbers a person reads at a glance: 1.2k, 3.4M, 12.3%. */
export function compact(value: number): string {
  if (!Number.isFinite(value))
    return '0'

  const abs = Math.abs(value)
  if (abs >= 1_000_000_000)
    return `${format('.1f')(value / 1_000_000_000)}B`
  if (abs >= 1_000_000)
    return `${format('.1f')(value / 1_000_000)}M`
  if (abs >= 10_000)
    return `${format('.1f')(value / 1000)}k`
  if (abs >= 1000)
    return format(',')(Math.round(value))
  if (Number.isInteger(value))
    return String(value)

  return format('.2f')(value)
}

/** Currency, in the report's own currency, without inventing precision. */
export function money(value: number, currency = 'USD'): string {
  const safeValue = Number.isFinite(value) ? value : 0
  const code = typeof currency === 'string' && /^[A-Z]{3}$/i.test(currency.trim()) ? currency.trim().toUpperCase() : 'USD'
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      maximumFractionDigits: Math.abs(safeValue) >= 1000 ? 0 : 2,
    }).format(safeValue)
  }
  catch {
    return `${compact(safeValue)} ${code}`
  }
}

/** Format a chart value as either a compact number or currency. */
export function formatValue(value: number, unit: 'number' | 'currency' = 'number', currency = 'USD'): string {
  return unit === 'currency' ? money(value, currency) : compact(value)
}

/** A percentage change, signed, or a dash when there is nothing to compare to. */
export function delta(change: number | null): string {
  if (change === null || !Number.isFinite(change))
    return '-'

  const percent = change * 100
  const rounded = Math.abs(percent) >= 100 ? Math.round(percent) : Math.round(percent * 10) / 10
  if (Object.is(rounded, -0) || rounded === 0)
    return '0%'
  return `${rounded > 0 ? '+' : ''}${rounded}%`
}

export function plotArea(result: EngineResult, box: Box = DEFAULT_BOX): PlotArea {
  const innerWidth = box.width - box.left - box.right
  const innerHeight = box.height - box.top - box.bottom
  const list = Array.isArray(result?.series) ? result.series : []
  const points = list.reduce((max, s) => Math.max(max, Array.isArray(s?.points) ? s.points.length : 0), 0)

  let minVal = 0
  let maxVal = 0
  for (const series of list) {
    if (!Array.isArray(series?.points))
      continue
    for (const point of series.points) {
      const v = Number(point?.value)
      if (!Number.isFinite(v))
        continue
      if (v > maxVal) maxVal = v
      if (v < minVal) minVal = v
    }
  }

  const yMin = minVal < 0 ? -niceCeiling(Math.abs(minVal)) : 0
  const yMax = maxVal > 0 ? niceCeiling(maxVal) : (yMin < 0 ? 0 : 1)

  const linearX = scaleLinear()
    .domain([0, Math.max(1, points - 1)])
    .range([box.left, box.left + innerWidth])
  const x = points === 1
    ? () => box.left + innerWidth / 2
    : (value: number) => linearX(value)

  const y = scaleLinear()
    .domain([yMin, yMax])
    .range([box.top + innerHeight, box.top])

  return { x, y, yMin, yMax, innerWidth, innerHeight, box }
}

/** The next 1, 2 or 5 times a power of ten, so axis labels read cleanly. */
export function niceCeiling(value: number): number {
  if (!Number.isFinite(value) || value <= 0)
    return 1

  const magnitude = 10 ** Math.floor(Math.log10(value))
  const normalized = value / magnitude

  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10
  return step * magnitude
}

/** Four gridlines and their labels, spanning yMin to yMax. */
export function ticks(
  _result: EngineResult,
  plot: PlotArea,
  count = 4,
  formatter: (value: number) => string = compact,
): Array<{ value: number, y: number, label: string }> {
  const step = (plot.yMax - plot.yMin) / count

  return Array.from({ length: count + 1 }, (_, i) => {
    const value = plot.yMin + step * i
    return { value, y: plot.y(value), label: formatter(value) }
  })
}

/**
 * X-axis labels, thinned so they never collide.
 *
 * Pass `centered = true` for bar charts so each label sits under the center of
 * its bar slot rather than on the linear line-chart scale.
 */
export function timeLabels(
  result: EngineResult,
  plot: PlotArea,
  formatLabel: (iso: string) => string,
  centered = false,
): Array<{ x: number, label: string }> {
  const list = Array.isArray(result?.series) ? result.series : []
  let points: Point[] = []
  for (const s of list) {
    if (Array.isArray(s?.points) && s.points.length > points.length)
      points = s.points
  }
  if (points.length === 0)
    return []

  const perLabel = 64
  const maximum = Math.max(2, Math.floor(plot.innerWidth / perLabel))
  const stride = Math.max(1, Math.ceil(points.length / maximum))
  const slot = plot.innerWidth / Math.max(1, points.length)

  const labels: Array<{ x: number, label: string }> = []
  for (let i = 0; i < points.length; i += stride) {
    const xPos = centered ? plot.box.left + (i + 0.5) * slot : plot.x(i)
    labels.push({ x: xPos, label: formatLabel(points[i]!.t) })
  }

  return labels
}

/** A short date for an axis: "14 Aug", or "Aug" at month grain. */
export function shortDate(iso: string, grain?: string): string {
  if (typeof iso !== 'string' || !iso)
    return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime()))
    return iso

  if (grain === 'month')
    return new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(date)

  if (grain === 'hour')
    return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).format(date)

  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(date)
}

/** The full date, for a tooltip, where there is room to be unambiguous. */
export function longDate(iso: string, grain?: string): string {
  if (typeof iso !== 'string' || !iso)
    return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime()))
    return iso

  if (grain === 'hour')
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).format(date)

  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date)
}

/** The `d` for a series line. Monotone so it never overshoots into nonsense. */
export function linePath(series: Series, plot: PlotArea): string {
  const pts = Array.isArray(series?.points) ? series.points : []
  const generator = line()
    .defined((point: Point) => point !== null && point !== undefined && typeof point.value === 'number' && Number.isFinite(point.value))
    .x((_: Point, index: number) => plot.x(index))
    .y((point: Point) => plot.y(point.value))
    .curve(curveMonotoneX)

  return String(generator(pts) ?? '')
}

/** The `d` for a filled area under a series, anchored to the y = 0 baseline. */
export function areaPath(series: Series, plot: PlotArea): string {
  const pts = Array.isArray(series?.points) ? series.points : []
  const finiteCount = pts.filter(p => p !== null && p !== undefined && typeof p.value === 'number' && Number.isFinite(p.value)).length
  if (finiteCount < 2)
    return ''
  const baseline = plot.y(0)
  const generator = area()
    .defined((point: Point) => point !== null && point !== undefined && typeof point.value === 'number' && Number.isFinite(point.value))
    .x((_: Point, index: number) => plot.x(index))
    .y0(baseline)
    .y1((point: Point) => plot.y(point.value))
    .curve(curveMonotoneX)

  return String(generator(pts) ?? '')
}

export interface BarRect {
  x: number
  y: number
  width: number
  height: number
  value: number
  label: string
}

/**
 * Bar geometry, with a 2px gap between neighbours.
 *
 * The gap is not decoration. Adjacent fills of similar colour read as one shape
 * without it, and the palette's tightest pair sits in the band where separation
 * has to come from something other than hue.
 */
export function bars(result: EngineResult, plot: PlotArea, seriesIndex = 0): BarRect[] {
  const list = Array.isArray(result?.series) ? result.series : []
  const series = list[seriesIndex]
  if (!series || !Array.isArray(series.points))
    return []

  const count = series.points.length
  const slot = plot.innerWidth / Math.max(1, count)
  const pad = slot > 4 ? 2 : 0
  const width = Math.max(0.5, slot - pad)
  const baseline = plot.y(0)

  return series.points.map((point, index) => {
    const val = Number.isFinite(point.value) ? point.value : 0
    const py = plot.y(val)
    const top = Math.min(py, baseline)
    const rawHeight = Math.abs(baseline - py)
    return {
      x: plot.box.left + index * slot + pad / 2,
      y: top,
      width,
      // Never negative, and never zero-height for a non-zero value: a bar that
      // rounds away is a value the reader cannot see.
      height: val === 0 ? 0 : Math.max(1, rawHeight),
      value: val,
      label: point.t,
    }
  })
}

export interface GroupedBarRect extends BarRect {
  seriesKey: string
  color: string
}

function truncateAxisLabel(text: string, maxChars: number): string {
  const clean = String(text ?? '')
  if (clean.length <= maxChars)
    return clean
  return `${clean.slice(0, Math.max(1, maxChars - 1))}…`
}

/**
 * Bar geometry supporting single-series, categorical (1 point per series),
 * and multi-series grouped time charts.
 */
export function groupedBars(result: EngineResult, plot: PlotArea): {
  rects: GroupedBarRect[]
  xLabels: Array<{ x: number, label: string }>
  categorical: boolean
} {
  const list = Array.isArray(result?.series) ? result.series : []
  if (list.length === 0)
    return { rects: [], xLabels: [], categorical: false }

  const baseline = plot.y(0)
  const isCategorical = list.length > 1 && list.every(s => Array.isArray(s.points) && s.points.length <= 1)

  if (isCategorical) {
    const slot = plot.innerWidth / Math.max(1, list.length)
    const pad = slot > 6 ? 4 : slot > 2 ? 1 : 0
    const width = Math.max(0.5, slot - pad)
    const rects: GroupedBarRect[] = list.map((series, index) => {
      const raw = series.points[0]?.value ?? series.total ?? 0
      const val = Number.isFinite(raw) ? raw : 0
      const py = plot.y(val)
      const top = Math.min(py, baseline)
      const rawHeight = Math.abs(baseline - py)
      return {
        x: plot.box.left + index * slot + pad / 2,
        y: top,
        width,
        height: val === 0 ? 0 : Math.max(1, rawHeight),
        value: val,
        label: series.key,
        seriesKey: series.key,
        color: seriesColor(index, series.key),
      }
    })
    const stride = Math.max(1, Math.ceil(list.length / Math.max(2, Math.floor(plot.innerWidth / 64))))
    const maxChars = Math.max(4, Math.floor((slot * stride) / 7))
    const xLabels: Array<{ x: number, label: string }> = []
    for (let i = 0; i < list.length; i += stride)
      xLabels.push({ x: plot.box.left + (i + 0.5) * slot, label: truncateAxisLabel(list[i]!.key, maxChars) })
    return { rects, xLabels, categorical: true }
  }

  if (list.length === 1) {
    const color = seriesColor(0, list[0]!.key)
    const rects: GroupedBarRect[] = bars(result, plot, 0).map(rect => ({
      ...rect,
      seriesKey: list[0]!.key,
      color,
    }))
    return { rects, xLabels: [], categorical: false }
  }

  // Multi-series time bars: cluster one sub-bar per series inside each time slot.
  const bucketCount = Math.max(1, ...list.map(s => (Array.isArray(s.points) ? s.points.length : 0)))
  const slot = plot.innerWidth / bucketCount
  const groupPad = Math.min(6, slot * 0.12)
  const groupWidth = Math.max(0.5, slot - groupPad)
  const subSlot = groupWidth / list.length
  const subPad = subSlot > 4 ? 2 : 0
  const barWidth = Math.max(0.5, subSlot - subPad)
  const rects: GroupedBarRect[] = []

  for (let sIdx = 0; sIdx < list.length; sIdx++) {
    const series = list[sIdx]!
    const color = seriesColor(sIdx, series.key)
    const pts = Array.isArray(series.points) ? series.points : []
    for (let bIdx = 0; bIdx < pts.length; bIdx++) {
      const point = pts[bIdx]!
      const val = Number.isFinite(point.value) ? point.value : 0
      const py = plot.y(val)
      const top = Math.min(py, baseline)
      const rawHeight = Math.abs(baseline - py)
      rects.push({
        x: plot.box.left + bIdx * slot + groupPad / 2 + sIdx * subSlot + subPad / 2,
        y: top,
        width: barWidth,
        height: val === 0 ? 0 : Math.max(1, rawHeight),
        value: val,
        label: point.t,
        seriesKey: series.key,
        color,
      })
    }
  }

  return { rects, xLabels: [], categorical: false }
}

export interface DonutSlice {
  path: string
  value: number
  key: string
  color: string
  percent: number
}

/**
 * Donut slices, largest first, with a 2px gap between them.
 *
 * A donut rather than a pie: the hole gives the total somewhere to live, and a
 * reader compares arc lengths rather than trying to judge angles at the centre.
 */
export function donut(result: EngineResult, radius = 90, thickness = 28): DonutSlice[] {
  const list = (Array.isArray(result?.series) ? result.series : []).filter(
    series => Number.isFinite(series?.total) && series.total > 0,
  )
  const total = list.reduce((sum, series) => sum + series.total, 0)
  if (total <= 0)
    return []

  const ordered = list.slice().sort((a, b) => b.total - a.total)
  const gap = ordered.length > 1 ? 0.02 : 0

  let start = -Math.PI / 2
  return ordered.map((series, index) => {
    const fraction = series.total / total
    const span = fraction * Math.PI * 2
    // Full-circle SVG arc from start to start is degenerate; clamp just under 2*PI.
    const clampedSpan = ordered.length === 1 ? Math.PI * 1.9999 : span
    const end = start + clampedSpan
    const sliceGap = Math.min(gap, clampedSpan * 0.25)
    const arcStart = start + sliceGap / 2
    const arcEnd = Math.max(arcStart + 0.0005, end - sliceGap / 2)
    const path = arcPath(arcStart, arcEnd, radius, radius - thickness)
    const slice = {
      path,
      value: series.total,
      key: series.key,
      color: seriesColor(index, series.key),
      percent: fraction,
    }
    start = end
    return slice
  })
}

/** An annulus segment, drawn by hand so the hole is exact. */
function arcPath(start: number, end: number, outer: number, inner: number): string {
  const large = end - start > Math.PI ? 1 : 0
  const p = (radius: number, angle: number): [number, number] => [radius * Math.cos(angle), radius * Math.sin(angle)]

  const [x1, y1] = p(outer, start)
  const [x2, y2] = p(outer, end)
  const [x3, y3] = p(inner, end)
  const [x4, y4] = p(inner, start)

  return [
    `M${x1.toFixed(2)},${y1.toFixed(2)}`,
    `A${outer},${outer} 0 ${large} 1 ${x2.toFixed(2)},${y2.toFixed(2)}`,
    `L${x3.toFixed(2)},${y3.toFixed(2)}`,
    `A${inner},${inner} 0 ${large} 0 ${x4.toFixed(2)},${y4.toFixed(2)}`,
    'Z',
  ].join(' ')
}

/**
 * Whether a chart should carry a legend.
 *
 * Always, for two or more series: identity must never rest on colour alone, and
 * one adjacent pair in this palette is inside the band where that is not merely
 * good practice but the condition under which the palette is usable at all.
 *
 * A single series needs none. Its title already names it, and a legend of one
 * is a box that says the same thing twice.
 */
export function needsLegend(result: EngineResult): boolean {
  return Array.isArray(result?.series) && result.series.length > 1
}
