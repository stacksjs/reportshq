import type { DatePreset, RunRange } from './types'
import { DATE_PRESETS } from './types'

export const DATE_PRESET_LABELS: Record<DatePreset, string> = {
  '7d': 'Last 7 days',
  '14d': 'Last 14 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  'mtd': 'Month to date',
  'qtd': 'Quarter to date',
  'ytd': 'Year to date',
  'last_month': 'Last month',
  'last_quarter': 'Last quarter',
  'last_year': 'Last year',
}

export function isDatePreset(value: unknown): value is DatePreset {
  return typeof value === 'string' && (DATE_PRESETS as readonly string[]).includes(value)
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function formatYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`
}

function todayPartsInZone(now: Date, timezone: string): { year: number, month: number, day: number } {
  let tz = timezone || 'UTC'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(now)
  }
  catch {
    tz = 'UTC'
  }
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const parts = Object.fromEntries(formatter.formatToParts(now).map(part => [part.type, part.value]))
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
  }
}

function shiftCalendarDays(year: number, month: number, day: number, deltaDays: number): string {
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays))
  return formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/**
 * Resolve a relative date preset into inclusive `YYYY-MM-DD` `from` and `to`
 * bounds in the reader's timezone.
 */
export function resolveDatePreset(
  preset: DatePreset,
  timezone = 'UTC',
  now: Date = new Date(),
): { from: string, to: string } {
  const { year, month, day } = todayPartsInZone(now, timezone)
  const today = formatYmd(year, month, day)

  switch (preset) {
    case '7d':
      return { from: shiftCalendarDays(year, month, day, -6), to: today }
    case '14d':
      return { from: shiftCalendarDays(year, month, day, -13), to: today }
    case '30d':
      return { from: shiftCalendarDays(year, month, day, -29), to: today }
    case '90d':
      return { from: shiftCalendarDays(year, month, day, -89), to: today }
    case 'mtd':
      return { from: formatYmd(year, month, 1), to: today }
    case 'qtd': {
      const qStartMonth = Math.floor((month - 1) / 3) * 3 + 1
      return { from: formatYmd(year, qStartMonth, 1), to: today }
    }
    case 'ytd':
      return { from: formatYmd(year, 1, 1), to: today }
    case 'last_month': {
      const prevYear = month === 1 ? year - 1 : year
      const prevMonth = month === 1 ? 12 : month - 1
      return {
        from: formatYmd(prevYear, prevMonth, 1),
        to: formatYmd(prevYear, prevMonth, lastDayOfMonth(prevYear, prevMonth)),
      }
    }
    case 'last_quarter': {
      const currentQ = Math.floor((month - 1) / 3)
      const prevQ = currentQ === 0 ? 3 : currentQ - 1
      const prevYear = currentQ === 0 ? year - 1 : year
      const startMonth = prevQ * 3 + 1
      const endMonth = startMonth + 2
      return {
        from: formatYmd(prevYear, startMonth, 1),
        to: formatYmd(prevYear, endMonth, lastDayOfMonth(prevYear, endMonth)),
      }
    }
    case 'last_year':
      return {
        from: formatYmd(year - 1, 1, 1),
        to: formatYmd(year - 1, 12, 31),
      }
  }
}
