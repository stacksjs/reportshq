/**
 * Turning engine results into the geometry a chart draws.
 *
 * Self-contained with zero external runtime dependencies so the compiled
 * web-component bundle stays lean across Stacks, Laravel, and Filament surfaces.
 * Colour comes from CSS custom properties so every chart follows light, dark,
 * high-contrast, and print themes automatically.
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
 * Left is sized for compact signed currency labels (e.g. -$12.4k); bottom fits
 * one line of tick text.
 */
export const DEFAULT_BOX: Box = { width: 720, height: 260, top: 12, right: 24, bottom: 26, left: 56 }

export interface PlotArea {
  x: (value: number) => number
  y: (value: number) => number
  /** The bottom of the y domain (0 for non-negative series, negative floor when data goes below zero). */
  yMin: number
  /** The top of the y domain. */
  yMax: number
  /** Nice tick step used to construct yMin..yMax so 0 is always an exact tick on mixed-sign ranges. */
  yStep: number
  innerWidth: number
  innerHeight: number
  box: Box
}

const SERIES_FALLBACKS = ['#6860f2', '#128c7e', '#d97706', '#b8336a', '#0284c7'] as const
const INT_FORMAT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

function makeLinearScale(d0: number, d1: number, r0: number, r1: number): (v: number) => number {
  const span = d1 - d0
  if (span === 0)
    return () => (r0 + r1) / 2
  const factor = (r1 - r0) / span
  return (value: number) => r0 + (value - d0) * factor
}

/**
 * The series colour for a slot, as a CSS variable reference.
 */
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
    return `${(value / 1_000_000_000).toFixed(1)}B`
  if (abs >= 1_000_000)
    return `${(value / 1_000_000).toFixed(1)}M`
  if (abs >= 10_000)
    return `${(value / 1000).toFixed(1)}k`
  if (abs >= 1000)
    return INT_FORMAT.format(Math.round(value))
  if (Number.isInteger(value))
    return String(value)

  return value.toFixed(2)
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

/** Compact currency for narrow Y-axis ticks (e.g. $1.5M, -$12.4k) so labels never clip. */
export function compactMoney(value: number, currency = 'USD'): string {
  const safeValue = Number.isFinite(value) ? value : 0
  const code = typeof currency === 'string' && /^[A-Z]{3}$/i.test(currency.trim()) ? currency.trim().toUpperCase() : 'USD'
  if (Math.abs(safeValue) < 10_000)
    return money(safeValue, code)
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(safeValue)
  }
  catch {
    return `${compact(safeValue)} ${code}`
  }
}

/** Format a fraction (0..1) as a concise percentage (e.g. 0.425 -> "42.5%"). */
export function percent(value: number): string {
  const safeValue = Number.isFinite(value) ? value : 0
  const pct = safeValue * 100
  const digits = Math.abs(pct) >= 100 || Number.isInteger(pct) ? 0 : 1
  return `${pct.toFixed(digits)}%`
}

/** Format a chart value as a compact number, currency, or percentage (headlines, tooltips). */
export function formatValue(value: number, unit: 'number' | 'currency' | 'percent' = 'number', currency = 'USD'): string {
  if (unit === 'currency')
    return money(value, currency)
  if (unit === 'percent')
    return percent(value)
  return compact(value)
}

/** Format a Y-axis tick label concisely so large currency values never clip the SVG left margin. */
export function formatAxisValue(value: number, unit: 'number' | 'currency' | 'percent' = 'number', currency = 'USD'): string {
  if (unit === 'currency')
    return compactMoney(value, currency)
  if (unit === 'percent')
    return percent(value)
  return compact(value)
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

/**
 * Align sparse multi-series time data onto the sorted union of `point.t` labels
 * so points are never misplotted onto the wrong date by positional array index.
 */
export function alignSeriesByTime(result: EngineResult): EngineResult {
  const list = Array.isArray(result?.series) ? result.series : []
  if (list.length <= 1)
    return result

  const allSingle = list.every(s => Array.isArray(s?.points) && s.points.length <= 1)
  if (allSingle)
    return result

  const bucketSet = new Set<string>()
  let needsAlignment = false
  let firstKeys: string[] | null = null

  for (const s of list) {
    const pts = Array.isArray(s?.points) ? s.points : []
    const keys = pts.map(p => String(p?.t ?? ''))
    if (firstKeys === null)
      firstKeys = keys
    else if (keys.length !== firstKeys.length || keys.some((k, idx) => k !== firstKeys![idx]))
      needsAlignment = true
    for (const k of keys) {
      if (k !== '')
        bucketSet.add(k)
    }
  }

  if (!needsAlignment || bucketSet.size === 0)
    return result

  const sorted = [...bucketSet].sort()
  const aligned: Series[] = list.map((s) => {
    const byT = new Map<string, number>()
    for (const p of Array.isArray(s?.points) ? s.points : []) {
      const t = String(p?.t ?? '')
      if (t !== '')
        byT.set(t, p.value)
    }
    return {
      ...s,
      points: sorted.map(t => ({ t, value: byT.has(t) ? byT.get(t)! : Number.NaN })),
    }
  })

  return { ...result, series: aligned }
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

export function plotArea(result: EngineResult, box: Box = DEFAULT_BOX, tickCount = 4): PlotArea {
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

  let yMin: number
  let yMax: number
  let yStep: number
  if (minVal < 0 && maxVal > 0) {
    // Anchor a single nice step on 0 so mixed-sign ranges always include 0 cleanly.
    const rawSpan = maxVal - minVal
    yStep = niceCeiling(rawSpan / Math.max(1, tickCount))
    yMin = -Math.ceil(Math.abs(minVal) / yStep) * yStep
    yMax = Math.ceil(maxVal / yStep) * yStep
  }
  else {
    yMin = minVal < 0 ? -niceCeiling(Math.abs(minVal)) : 0
    yMax = maxVal > 0 ? niceCeiling(maxVal) : (yMin < 0 ? 0 : 1)
    yStep = (yMax - yMin) / Math.max(1, tickCount)
  }

  const linearX = makeLinearScale(0, Math.max(1, points - 1), box.left, box.left + innerWidth)
  const x = points === 1
    ? () => box.left + innerWidth / 2
    : (value: number) => linearX(value)

  const y = makeLinearScale(yMin, yMax, box.top + innerHeight, box.top)

  return { x, y, yMin, yMax, yStep, innerWidth, innerHeight, box }
}

/** Gridlines and their labels, spanning yMin to yMax (guaranteed to include 0 on mixed-sign ranges). */
export function ticks(
  _result: EngineResult,
  plot: PlotArea,
  count = 4,
  formatter: (value: number) => string = compact,
): Array<{ value: number, y: number, label: string }> {
  if (plot.yMin < 0 && plot.yMax > 0 && plot.yStep > 0) {
    const out: Array<{ value: number, y: number, label: string }> = []
    const steps = Math.round((plot.yMax - plot.yMin) / plot.yStep)
    for (let i = 0; i <= steps; i++) {
      const raw = plot.yMin + plot.yStep * i
      const value = Math.abs(raw) < plot.yStep * 1e-9 ? 0 : Number(raw.toPrecision(10))
      out.push({ value, y: plot.y(value), label: formatter(value) })
    }
    return out
  }

  const step = (plot.yMax - plot.yMin) / count
  return Array.from({ length: count + 1 }, (_, i) => {
    const raw = plot.yMin + step * i
    const value = Math.abs(raw) < step * 1e-9 ? 0 : raw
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

/**
 * Fritsch-Carlson monotone cubic spline segments (matches D3 `curveMonotoneX`
 * without pulling in 60 KB of D3 color/locale machinery).
 */
function monotoneSegments(coords: Array<[number, number]>): string {
  const n = coords.length
  if (n === 0)
    return ''
  const f = (v: number) => Number(v.toFixed(2))
  if (n === 1)
    return `M${f(coords[0]![0])},${f(coords[0]![1])}`
  if (n === 2)
    return `M${f(coords[0]![0])},${f(coords[0]![1])}L${f(coords[1]![0])},${f(coords[1]![1])}`

  const dx: number[] = []
  const m: number[] = []
  for (let i = 0; i < n - 1; i++) {
    const h = coords[i + 1]![0] - coords[i]![0]
    dx.push(h)
    m.push(h === 0 ? 0 : (coords[i + 1]![1] - coords[i]![1]) / h)
  }

  const t: number[] = new Array(n).fill(0)
  t[0] = m[0]!
  t[n - 1] = m[n - 2]!
  for (let i = 1; i < n - 1; i++) {
    const m0 = m[i - 1]!
    const m1 = m[i]!
    if (m0 * m1 <= 0) {
      t[i] = 0
    }
    else {
      const h0 = dx[i - 1]!
      const h1 = dx[i]!
      const w0 = 2 * h1 + h0
      const w1 = h1 + 2 * h0
      t[i] = (w0 + w1) / (w0 / m0 + w1 / m1)
    }
  }

  const parts = [`M${f(coords[0]![0])},${f(coords[0]![1])}`]
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = coords[i]!
    const [x1, y1] = coords[i + 1]!
    const h = (x1 - x0) / 3
    parts.push(`C${f(x0 + h)},${f(y0 + h * t[i]!)},${f(x1 - h)},${f(y1 - h * t[i + 1]!)},${f(x1)},${f(y1)}`)
  }
  return parts.join('')
}

function splitDefinedRuns(points: Point[], plot: PlotArea): Array<Array<[number, number]>> {
  const runs: Array<Array<[number, number]>> = []
  let current: Array<[number, number]> = []
  for (let i = 0; i < points.length; i++) {
    const pt = points[i]
    if (pt !== null && pt !== undefined && typeof pt.value === 'number' && Number.isFinite(pt.value)) {
      current.push([plot.x(i), plot.y(pt.value)])
    }
    else if (current.length > 0) {
      runs.push(current)
      current = []
    }
  }
  if (current.length > 0)
    runs.push(current)
  return runs
}

/** The `d` for a series line. Monotone so it never overshoots into nonsense. */
export function linePath(series: Series, plot: PlotArea): string {
  const pts = Array.isArray(series?.points) ? series.points : []
  return splitDefinedRuns(pts, plot).map(monotoneSegments).join('')
}

/** The `d` for a filled area under a series, anchored to the y = 0 baseline. */
export function areaPath(series: Series, plot: PlotArea): string {
  const pts = Array.isArray(series?.points) ? series.points : []
  const runs = splitDefinedRuns(pts, plot).filter(run => run.length >= 2)
  if (runs.length === 0)
    return ''
  const baseline = Number(plot.y(0).toFixed(2))
  return runs.map((run) => {
    const top = monotoneSegments(run)
    const firstX = Number(run[0]![0].toFixed(2))
    const lastX = Number(run[run.length - 1]![0].toFixed(2))
    return `${top}L${lastX},${baseline}L${firstX},${baseline}Z`
  }).join('')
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
      height: val === 0 ? 0 : Math.max(1, rawHeight),
      value: val,
      label: point.t || series.key,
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
  const aligned = alignSeriesByTime(result)
  const list = Array.isArray(aligned?.series) ? aligned.series : []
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
    const rects: GroupedBarRect[] = bars(aligned, plot, 0).map(rect => ({
      ...rect,
      seriesKey: list[0]!.key,
      color,
    }))
    return { rects, xLabels: [], categorical: false }
  }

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

/** Whether a chart should carry a legend (always for 2+ series). */
export function needsLegend(result: EngineResult): boolean {
  return Array.isArray(result?.series) && result.series.length > 1
}

/** Stacked bar geometry for `bar_stacked` and `bar_stacked_100` variants. */
export function stackedBars(
  result: EngineResult,
  box: Box = DEFAULT_BOX,
  hundredPercent = false,
): {
  plot: PlotArea
  rects: Array<{ x: number, y: number, width: number, height: number, value: number, rawValue: number, label: string, seriesKey: string, color: string }>
} {
  const list = Array.isArray(result?.series) ? result.series : []
  const count = list.reduce((max, s) => Math.max(max, Array.isArray(s?.points) ? s.points.length : 0), 0)
  if (count === 0 || list.length === 0)
    return { plot: plotArea(result, box), rects: [] }

  const totalsBySlot: number[] = Array.from({ length: count }, () => 0)
  for (let i = 0; i < count; i++) {
    let posSum = 0
    for (const s of list) {
      const v = s.points?.[i]?.value
      if (typeof v === 'number' && Number.isFinite(v) && v > 0)
        posSum += v
    }
    totalsBySlot[i] = posSum
  }

  const maxStack = hundredPercent ? 1 : Math.max(1, ...totalsBySlot)
  const syntheticResult: EngineResult = {
    series: [{ key: '_stack', total: maxStack, points: Array.from({ length: count }, (_, i) => ({ t: list[0]?.points?.[i]?.t ?? String(i), value: i === 0 ? maxStack : 0 })) }],
    grain: result.grain,
  }
  const plot = plotArea(syntheticResult, box)
  const slotWidth = plot.innerWidth / Math.max(1, count)
  const barW = Math.max(8, Math.min(48, slotWidth * 0.64))

  const rects: Array<{ x: number, y: number, width: number, height: number, value: number, rawValue: number, label: string, seriesKey: string, color: string }> = []
  for (let i = 0; i < count; i++) {
    let running = 0
    const slotTotal = totalsBySlot[i] || 0
    const cx = count === 1 ? box.left + plot.innerWidth / 2 : box.left + slotWidth * (i + 0.5)
    const x = cx - barW / 2
    for (let sIdx = 0; sIdx < list.length; sIdx++) {
      const s = list[sIdx]!
      const pt = s.points?.[i]
      const raw = typeof pt?.value === 'number' && Number.isFinite(pt.value) && pt.value > 0 ? pt.value : 0
      const plottedVal = hundredPercent ? (slotTotal > 0 ? raw / slotTotal : 0) : raw
      if (plottedVal <= 0)
        continue
      const yBottom = plot.y(running)
      const yTop = plot.y(running + plottedVal)
      running += plottedVal
      rects.push({
        x,
        y: Math.min(yTop, yBottom),
        width: barW,
        height: Math.max(0, Math.abs(yBottom - yTop)),
        value: plottedVal,
        rawValue: raw,
        label: pt?.t ?? String(i),
        seriesKey: s.key,
        color: seriesColor(sIdx, s.key),
      })
    }
  }

  return { plot, rects }
}

/** Stacked area SVG polygons for `area_stacked` multi-series composition. */
export function stackedAreaPaths(
  result: EngineResult,
  box: Box = DEFAULT_BOX,
): {
  plot: PlotArea
  bands: Array<{ key: string, color: string, fill: string, line: string, total: number }>
} {
  const list = Array.isArray(result?.series) ? result.series : []
  const count = list.reduce((max, s) => Math.max(max, Array.isArray(s?.points) ? s.points.length : 0), 0)
  if (count === 0 || list.length === 0)
    return { plot: plotArea(result, box), bands: [] }

  const cumTop: number[][] = []
  let maxStack = 0
  for (let sIdx = 0; sIdx < list.length; sIdx++) {
    const row: number[] = []
    for (let i = 0; i < count; i++) {
      const prev = sIdx === 0 ? 0 : cumTop[sIdx - 1]![i]!
      const raw = list[sIdx]!.points?.[i]?.value
      const val = typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : 0
      const next = prev + val
      if (next > maxStack) maxStack = next
      row.push(next)
    }
    cumTop.push(row)
  }

  const synthetic: EngineResult = {
    series: [{ key: '_stack', total: maxStack, points: Array.from({ length: count }, (_, i) => ({ t: list[0]?.points?.[i]?.t ?? String(i), value: i === 0 ? maxStack : 0 })) }],
    grain: result.grain,
  }
  const plot = plotArea(synthetic, box)

  const bands = list.map((s, sIdx) => {
    const topPts = cumTop[sIdx]!
    const botPts = sIdx === 0 ? Array.from({ length: count }, () => 0) : cumTop[sIdx - 1]!
    const topCoords = topPts.map((v, i) => `${plot.x(i).toFixed(1)},${plot.y(v).toFixed(1)}`)
    const botCoords = botPts.map((v, i) => `${plot.x(i).toFixed(1)},${plot.y(v).toFixed(1)}`).reverse()
    const line = topCoords.length > 0 ? `M${topCoords.join(' L')}` : ''
    const fill = topCoords.length > 1 ? `M${topCoords.join(' L')} L${botCoords.join(' L')} Z` : ''
    return {
      key: s.key,
      color: seriesColor(sIdx, s.key),
      fill,
      line,
      total: Number(s.total ?? 0),
    }
  })

  return { plot, bands }
}

/** Compact inline sparkline SVG path for KPI tiles. */
export function sparklinePath(series: Series | undefined, width = 128, height = 28): string {
  const pts = (series?.points ?? []).filter(p => typeof p?.value === 'number' && Number.isFinite(p.value))
  if (pts.length < 2)
    return ''
  let min = pts[0]!.value
  let max = pts[0]!.value
  for (const p of pts) {
    if (p.value < min) min = p.value
    if (p.value > max) max = p.value
  }
  const span = max - min || 1
  const pad = 2
  const innerW = Math.max(1, width - pad * 2)
  const innerH = Math.max(1, height - pad * 2)
  return pts.map((p, idx) => {
    const x = pad + (idx / (pts.length - 1)) * innerW
    const y = pad + innerH - ((p.value - min) / span) * innerH
    return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
}

/** Y pixel position of a horizontal goal/target reference line, or null if out of plot bounds. */
export function goalLineY(goalValue: number | undefined, plot: PlotArea): number | null {
  if (typeof goalValue !== 'number' || !Number.isFinite(goalValue))
    return null
  const y = plot.y(goalValue)
  if (!Number.isFinite(y))
    return null
  const top = plot.box.top
  const bottom = plot.box.height - plot.box.bottom
  return Math.max(top, Math.min(bottom, y))
}
