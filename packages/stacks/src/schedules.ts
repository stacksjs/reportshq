import type { RenderedBlock, RunRange, ScopeMap } from './types'
import type { Runner, StoredBlock } from './runner'
import { csv, filename, xlsx } from './export'

export type ScheduleCadence = 'hourly' | 'daily' | 'weekly' | 'monthly'

export type AlertOperator =
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'eq'
  | 'pct_change_below'
  | 'pct_change_above'

export interface AlertRule {
  /** Block id or title to inspect; defaults to the first data block when omitted. */
  blockId?: number
  blockTitle?: string
  op: AlertOperator
  threshold: number
  label?: string
}

export interface AlertEvaluation {
  rule: AlertRule
  triggered: boolean
  actual: number | null
  message: string
}

export interface ScheduleRecord {
  id: number
  reportId: number
  reportSlug: string
  reportName: string
  cadence: ScheduleCadence
  timezone: string
  /** Delivery destination identifiers (emails, Slack channels, webhook names). */
  recipients: string[]
  format: 'csv' | 'xlsx' | 'summary'
  /** Optional threshold alert rules; when `onlyOnAlert` is true, skips delivery if none fire. */
  alerts?: AlertRule[]
  onlyOnAlert?: boolean
  scope?: ScopeMap
  filters?: ScopeMap
  range?: RunRange
  enabled: boolean
  nextRunAt: string
  lastRunAt?: string | null
}

export interface DeliveryPayload {
  schedule: ScheduleRecord
  blocks: RenderedBlock[]
  alerts: AlertEvaluation[]
  attachment?: {
    filename: string
    contentType: string
    body: string | Uint8Array
    /** Base64-encoded body safe for JSON job queues. */
    base64: string
  }
  summaryText: string
}

/**
 * Host-supplied delivery callback (email, Slack, webhook).
 *
 * `@reportshq/stacks` never touches the network itself: the application injects
 * how a prepared payload is sent.
 */
export type DeliveryAdapter = (payload: DeliveryPayload) => Promise<void>

export interface ScheduleStore {
  listDue: (nowIso: string) => Promise<ScheduleRecord[]>
  markRun: (id: number, lastRunAt: string, nextRunAt: string) => Promise<void>
}

export class MemoryScheduleStore implements ScheduleStore {
  constructor(private readonly schedules: ScheduleRecord[] = []) {}

  add(schedule: ScheduleRecord): void {
    this.schedules.push(schedule)
  }

  async listDue(nowIso: string): Promise<ScheduleRecord[]> {
    const nowMs = Date.parse(nowIso)
    return this.schedules
      .filter(s => s.enabled && Date.parse(s.nextRunAt) <= nowMs)
      .map(s => ({ ...s }))
  }

  async markRun(id: number, lastRunAt: string, nextRunAt: string): Promise<void> {
    const found = this.schedules.find(s => s.id === id)
    if (found) {
      found.lastRunAt = lastRunAt
      found.nextRunAt = nextRunAt
    }
  }
}

export function computeNextRun(cadence: ScheduleCadence, from: Date): Date {
  const next = new Date(from.getTime())
  switch (cadence) {
    case 'hourly':
      next.setUTCHours(next.getUTCHours() + 1, 0, 0, 0)
      return next
    case 'daily':
      next.setUTCDate(next.getUTCDate() + 1)
      return next
    case 'weekly':
      next.setUTCDate(next.getUTCDate() + 7)
      return next
    case 'monthly':
      next.setUTCMonth(next.getUTCMonth() + 1)
      return next
  }
}

export function evaluateAlerts(blocks: RenderedBlock[], rules: AlertRule[]): AlertEvaluation[] {
  return rules.map((rule) => {
    const block = rule.blockId !== undefined
      ? blocks.find(b => b.id === rule.blockId)
      : rule.blockTitle
        ? blocks.find(b => b.title === rule.blockTitle)
        : blocks.find(b => b.kind !== 'note')

    if (!block || block.error) {
      return {
        rule,
        triggered: false,
        actual: null,
        message: `${rule.label ?? rule.blockTitle ?? 'Block'} could not be evaluated.`,
      }
    }

    const isPct = rule.op === 'pct_change_below' || rule.op === 'pct_change_above'
    const actual = isPct ? (block.comparison?.change ?? null) : block.total

    if (actual === null || !Number.isFinite(actual)) {
      return {
        rule,
        triggered: false,
        actual: null,
        message: `${rule.label ?? block.title ?? 'Block'} has no comparison value.`,
      }
    }

    let triggered = false
    switch (rule.op) {
      case 'gt': triggered = actual > rule.threshold; break
      case 'gte': triggered = actual >= rule.threshold; break
      case 'lt': triggered = actual < rule.threshold; break
      case 'lte': triggered = actual <= rule.threshold; break
      case 'eq': triggered = actual === rule.threshold; break
      case 'pct_change_below': triggered = actual < rule.threshold; break
      case 'pct_change_above': triggered = actual > rule.threshold; break
    }

    const name = rule.label ?? block.title ?? 'Metric'
    const formattedActual = isPct ? `${(actual * 100).toFixed(1)}%` : String(actual)
    const formattedThreshold = isPct ? `${(rule.threshold * 100).toFixed(1)}%` : String(rule.threshold)
    return {
      rule,
      triggered,
      actual,
      message: triggered
        ? `Alert triggered: ${name} is ${formattedActual} (${rule.op} ${formattedThreshold}).`
        : `${name} is ${formattedActual} (within threshold).`,
    }
  })
}

function toBase64(data: string | Uint8Array): string {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
  let binary = ''
  for (let i = 0; i < bytes.length; i++)
    binary += String.fromCharCode(bytes[i]!)
  return btoa(binary)
}

export function buildSummaryText(reportName: string, blocks: RenderedBlock[], alerts: AlertEvaluation[]): string {
  const lines: string[] = [reportName]
  const fired = alerts.filter(a => a.triggered)
  if (fired.length > 0) {
    lines.push('')
    for (const a of fired)
      lines.push(`! ${a.message}`)
  }
  lines.push('')
  for (const block of blocks) {
    if (block.kind === 'note')
      continue
    const title = block.title ?? block.kind
    if (block.error)
      lines.push(`- ${title}: ${block.error}`)
    else
      lines.push(`- ${title}: ${block.total}`)
  }
  return lines.join('\n')
}

export class ScheduleRunner {
  constructor(
    private readonly store: ScheduleStore,
    private readonly runner: Runner,
    private readonly loadBlocks: (reportId: number) => Promise<StoredBlock[]>,
    private readonly deliver: DeliveryAdapter,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async runSchedule(schedule: ScheduleRecord): Promise<{ delivered: boolean, alerts: AlertEvaluation[] }> {
    const storedBlocks = await this.loadBlocks(schedule.reportId)
    const blocks = await this.runner.report(storedBlocks, schedule.timezone, schedule.range, {
      scope: schedule.scope,
      reportFilters: schedule.filters,
      fresh: true,
    })

    const alerts = evaluateAlerts(blocks, schedule.alerts ?? [])
    const anyTriggered = alerts.some(a => a.triggered)

    if (schedule.onlyOnAlert && !anyTriggered)
      return { delivered: false, alerts }

    let attachment: DeliveryPayload['attachment']
    if (schedule.format === 'csv') {
      const body = csv(blocks)
      attachment = {
        filename: filename(schedule.reportSlug, 'csv'),
        contentType: 'text/csv; charset=utf-8',
        body,
        base64: toBase64(body),
      }
    }
    else if (schedule.format === 'xlsx') {
      const body = xlsx(blocks, schedule.reportName)
      attachment = {
        filename: filename(schedule.reportSlug, 'xlsx'),
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        body,
        base64: toBase64(body),
      }
    }

    await this.deliver({
      schedule,
      blocks,
      alerts,
      ...(attachment ? { attachment } : {}),
      summaryText: buildSummaryText(schedule.reportName, blocks, alerts),
    })

    return { delivered: true, alerts }
  }

  async runDue(): Promise<Array<{ scheduleId: number, delivered: boolean, alerts: AlertEvaluation[] }>> {
    const current = this.now()
    const due = await this.store.listDue(current.toISOString())
    const results: Array<{ scheduleId: number, delivered: boolean, alerts: AlertEvaluation[] }> = []

    for (const schedule of due) {
      const outcome = await this.runSchedule(schedule)
      const next = computeNextRun(schedule.cadence, current)
      await this.store.markRun(schedule.id, current.toISOString(), next.toISOString())
      results.push({ scheduleId: schedule.id, ...outcome })
    }

    return results
  }
}
