/**
 * Scene data for the homepage's cinema-bento layout.
 *
 * The view stays a template: every animated line, tab, step and pillar is
 * declared here as plain data, highlighted on the server, and timed on one
 * millisecond clock so the desktop window and the phone tell one story in
 * lockstep. Timing reaches the page as classes, never as an inline style:
 * `dl-N` and `in-N`/`out-N` are N hundred milliseconds, `ch-N` is a line's
 * length and `to-N` a bar's width in percent. resources/data/home-css.ts emits
 * one rule per class the data uses, so the clock runs in 100ms steps, and
 * nothing here runs in the browser.
 *
 * Honesty notes, because this is marketing copy:
 * - The reporting packages are not on npm or Packagist yet. npm serves
 *   `@reportshq/stacks` 0.1.0, the earlier event forwarding SDK, and
 *   docs/quickstart.md says to run the reporting source from a checkout. So the
 *   story starts at the description, not at an install command, and the copy
 *   bar clones the repository.
 * - The description in the editor is the shape `ModelDescription` takes
 *   (packages/stacks/src/types.ts), the same one docs/quickstart.md shows.
 * - Every block answers with one query (packages/stacks/src/compiler.ts), and a
 *   block the description cannot answer carries a sentence instead of a number
 *   (`RenderedBlock.error`). The refusal shown is the registry's own message
 *   for an undescribed dimension (`Registry.dimension` in semantic.ts).
 * - The figures are a fixed sample and the report says so. The phone is the
 *   read-only viewer at /reports/{slug} in a phone browser.
 * - Both packages have share links and schedules. In Stacks the application
 *   supplies where they are kept and how a schedule is delivered
 *   (packages/stacks/src/shares.ts, schedules.ts); the Laravel package ships
 *   its own tables, mail and Filament pages. The copy says which has what.
 *   docs/stacks.md still says the Stacks routes have no share route, which
 *   4d6c2e91 made untrue.
 */
import type { RowLine } from './highlight'
import { escapeHtml, highlightCli, highlightPhp, highlightRow, highlightTs, visibleText } from './highlight'

/** Left-pane and right-pane character budgets, so nothing clips at 1440px or 390px. */
export const LEFT_BUDGET = 44
export const RIGHT_BUDGET = 28

/** One line of a panel, already highlighted, with its place on the clock. */
export interface TimedLine {
  html: string
  text: string
  kind: string
  delayMs: number
  chars: number
  durMs: number
  /** `dl-N ch-M`: the delay and length classes the typing animation reads. */
  cls: string
}

/** The clock's resolution: every delay is a whole number of these. */
export const STEP_MS = 100

/** Round up to the next step, so a line never starts before the one above has finished. */
export function onStep(ms: number): number {
  return Math.ceil(Math.max(0, ms) / STEP_MS) * STEP_MS
}

const tick = (ms: number): number => onStep(ms) / STEP_MS

/** Typing speed: about 18ms a character, never faster than 260ms or slower than 900ms. */
export function typingDuration(chars: number): number {
  return Math.min(900, Math.max(260, chars * 18))
}

export function timed(html: string, delayMs: number, kind = 'line'): TimedLine {
  const text = visibleText(html)
  const chars = Math.max(1, text.length)
  const durMs = typingDuration(chars)
  const at = onStep(delayMs)
  return { html, text, kind, delayMs: at, chars, durMs, cls: `dl-${tick(at)} ch-${chars}` }
}

/** A value that appears at `inMs` and, unless it is the last one, leaves at `outMs`. */
export interface TimedState {
  label: string
  inMs: number
  outMs: number | null
  final: boolean
  /** `in-N`, plus `out-N` for every state but the last. */
  cls: string
}

export function states(list: Array<[string, number]>): TimedState[] {
  return list.map(([label, inMs], index) => {
    const next = list[index + 1]
    const at = onStep(inMs)
    const outMs = next ? onStep(next[1]) : null
    return { label, inMs: at, outMs, final: !next, cls: outMs === null ? `in-${tick(at)}` : `in-${tick(at)} out-${tick(outMs)}` }
  })
}

/** What a block is waiting for, has answered, or has refused. */
export type BlockTone = 'wait' | 'ok' | 'refused'

export function blockTone(label: string): BlockTone {
  if (label === 'Refused')
    return 'refused'
  if (label === 'Waiting')
    return 'wait'
  return 'ok'
}

export function blockStates(list: Array<[string, number]>): Array<TimedState & { tone: BlockTone }> {
  return states(list).map(state => ({ ...state, tone: blockTone(state.label) }))
}

// Hero: one model described, and a report that answers as it is

/** The description, as it is typed into config/reportshq.ts. Each entry is a line and the pause before it. */
const EDITOR: Array<[string, number]> = [
  ['// config/reportshq.ts', 0],
  ['export const models = {', 80],
  ['  order: {', 60],
  ['    table: \'orders\',', 60],
  ['    measures: {', 60],
  ['      revenue: { aggregate: \'sum\',', 60],
  ['        column: \'total\', unit: \'currency\' },', 60],
  ['      orders: { aggregate: \'count\' },', 160],
  ['    },', 160],
  ['    time: { placed: \'created_at\' },', 60],
  ['    dimensions: { status: \'status\' },', 160],
  ['  },', 160],
  ['}', 60],
]

const EDITOR_START = 400

/** Lay the lines end to end on the clock, so each one finishes typing before the next starts. */
function layout(lines: Array<[string, number]>, start: number): TimedLine[] {
  const out: TimedLine[] = []
  let at = start
  for (const [text, pause] of lines) {
    at = onStep(at + pause)
    const line = timed(highlightTs(text), at, 'term-line')
    out.push(line)
    at = line.delayMs + line.durMs
  }
  return out
}

export const editorLines: TimedLine[] = layout(EDITOR, EDITOR_START)

/** When the line that starts with `prefix` has finished typing. */
function typedBy(prefix: string): number {
  const line = editorLines.find(entry => entry.text.trimStart().startsWith(prefix))
  if (!line)
    throw new Error(`No editor line starts with ${prefix}`)
  return line.delayMs + line.durMs
}

/** The beats of the story, on one clock: each block answers once its part of the description exists. */
export const BEATS = {
  revenue: onStep(typedBy('column: \'total\'') + 150),
  orders: onStep(typedBy('orders:') + 150),
  time: onStep(typedBy('time:') + 150),
  status: onStep(typedBy('dimensions:') + 150),
  // After the closing brace: the last line, not the first one that starts with a brace.
  refused: onStep((editorLines.at(-1)?.delayMs ?? 0) + (editorLines.at(-1)?.durMs ?? 0) + 350),
} as const

/** A fixed thirty days of sample revenue: a gentle rise, a weekend dip, a fixed wobble. Never random. */
export function sampleSeries(): number[] {
  const out: number[] = []
  const start = Date.UTC(2026, 6, 17)
  for (let day = 0; day < 30; day++) {
    const weekday = new Date(start + day * 86_400_000).getUTCDay()
    const weekend = weekday === 0 || weekday === 6
    const wobble = [0, 210, -140, 90, -60, 260, -190][day % 7] ?? 0
    out.push(Math.round((2600 + day * 38 + wobble) * (weekend ? 0.62 : 1)))
  }
  return out
}

const SERIES = sampleSeries()
export const revenueTotal = SERIES.reduce((sum, value) => sum + value, 0)
export const revenueLabel = `$${revenueTotal.toLocaleString('en-US')}`

/** Orders by status, a sample that adds up to the orders figure. */
export const statusBars = [
  { label: 'paid', value: 1102 },
  { label: 'pending', value: 121 },
  { label: 'refunded', value: 61 },
]
export const ordersTotal = statusBars.reduce((sum, bar) => sum + bar.value, 0)
export const ordersLabel = ordersTotal.toLocaleString('en-US')

/** The width each bar grows to, as a share of the largest, and when it grows. */
const largestStatus = Math.max(...statusBars.map(bar => bar.value))
export const statusBarRows = statusBars.map(bar => ({
  ...bar,
  display: bar.value.toLocaleString('en-US'),
  cls: `to-${Math.round((bar.value / largestStatus) * 100)} in-${tick(BEATS.status)}`,
}))

/** The line chart's path in a 300 by 90 box, drawn on the server. */
export function linePath(series: number[], width = 300, height = 90, pad = 6): string {
  const min = Math.min(...series)
  const max = Math.max(...series)
  const step = width / (series.length - 1)
  return series.map((value, index) => {
    const x = Math.round(index * step * 10) / 10
    const y = Math.round((pad + (1 - (value - min) / (max - min || 1)) * (height - pad * 2)) * 10) / 10
    return `${index === 0 ? 'M' : 'L'}${x} ${y}`
  }).join(' ')
}

export const revenuePath = linePath(SERIES)
export const revenueArea = `${revenuePath} L300 90 L0 90 Z`
export const lineCls = `in-${tick(BEATS.time)}`
export const barsCls = `in-${tick(BEATS.status)}`

/** The blocks in the report pane, each with what it shows before and after its beat. */
export const heroBlocks = {
  revenue: { title: 'Revenue', value: states([['No measure yet', 0], [revenueLabel, BEATS.revenue]]) },
  orders: { title: 'Orders', value: states([['No measure yet', 0], [ordersLabel, BEATS.orders]]) },
  line: { title: 'Revenue per day', caption: states([['Needs a time key', 0], ['30 days, by day', BEATS.time]]) },
  bars: { title: 'Orders by status', caption: states([['Needs a dimension', 0], ['3 statuses', BEATS.status]]) },
  refused: {
    title: 'Revenue by email',
    status: blockStates([['Waiting', 0], ['Refused', BEATS.refused]]),
    message: '\'order\' has no dimension called \'email\'. It has: status.',
    messageCls: `in-${tick(BEATS.refused)}`,
  },
}

/** The figures under the editor, each stepping on the same clock. */
export const editorStats = [
  { label: 'Measures', states: states([['0', 0], ['1', BEATS.revenue], ['2', BEATS.orders]]) },
  { label: 'Blocks answered', states: states([['0 of 5', 0], ['1 of 5', BEATS.revenue], ['2 of 5', BEATS.orders], ['3 of 5', BEATS.time], ['4 of 5', BEATS.status]]) },
  { label: 'Refused', states: states([['0', 0], ['1', BEATS.refused]]) },
]

/** Phone: the read-only viewer in a phone browser, on the same clock. */
export const phoneUrl = 'app.example.com/reports/store'
export const phoneRevenue = states([['No measure yet', 0], [revenueLabel, BEATS.revenue]])
/** The sample's own dates, stated rather than compared with a period it does not have. */
export const samplePeriod = '17 Jul to 15 Aug, by day'
export const phoneChange = states([['', 0], [samplePeriod, BEATS.time]])
export const phoneSpark = { path: linePath(SERIES, 120, 32, 3), cls: `in-${tick(BEATS.time)}` }
export const phoneBars = statusBarRows

/** The note the phone shows once the last block has had its answer. */
const PHONE_NOTE: Array<[string, number]> = [
  ['1 block was not answered', BEATS.refused + 300],
  ['It says why, not a number', BEATS.refused + 900],
]
export const phoneNote: TimedLine[] = PHONE_NOTE.map(([text, delay]) => timed(escapeHtml(text), delay, 'phone-note-line'))
export const phoneNoteCls = `in-${tick(BEATS.refused + 200)}`

// Hero pitch

/** The GitHub CLI form, because the full git URL does not fit the pitch column at 1440px. */
export const heroSnippet = 'gh repo clone stacksjs/reportshq'
export const heroSnippetHtml = highlightCli(heroSnippet)

export const platforms = [
  { icon: 'i-hugeicons-typescript-01', label: 'Stacks, in TypeScript' },
  { icon: 'i-hugeicons-php', label: 'Laravel, in PHP' },
  { icon: 'i-hugeicons-database', label: 'SQLite, MySQL and Postgres' },
  { icon: 'i-hugeicons-file-export', label: 'CSV and XLSX exports' },
  { icon: 'i-hugeicons-github', label: 'Source on GitHub' },
]

// Band: the code explorer

/** Rows of a list panel, each typing in at its own delay. */
function rows(list: RowLine[]): TimedLine[] {
  return list.map((line, index) => timed(highlightRow(line), 100 + index * 300, `row row--${line.tone}`))
}

/** Code in a panel: each line starts a beat after the one above, so the block reads top to bottom. */
function code(list: string[], highlight: (line: string) => string): TimedLine[] {
  return list.map((line, index) => timed(highlight(line), 100 + index * 100, 'code'))
}

export interface ExplorerTab {
  id: string
  label: string
  icon: string
  title: string
  lead: string
  points: string[]
  href: string
  panelTitle: string
  /** A second link, to a full-size picture outside the page router. */
  preview?: { href: string, label: string }
  /** Long lines scroll inside the card rather than wrap. */
  scroll: boolean
  lines: TimedLine[]
}

const STACKS_CODE = [
  '// config/reportshq.ts',
  'import type { ModelDescription } from \'@reportshq/stacks\'',
  '',
  'export const models: Record<string, ModelDescription> = {',
  '  order: {',
  '    table: \'orders\',',
  '    measures: {',
  '      revenue: { aggregate: \'sum\', column: \'total_amount\', unit: \'currency\' },',
  '      orders: { aggregate: \'count\' },',
  '    },',
  '    time: { placed: \'created_at\' },',
  '    dimensions: { status: \'status\' },',
  '  },',
  '}',
]

const LARAVEL_CODE = [
  '// config/reportshq.php',
  '\'models\' => [',
  '    \'order\' => [',
  '        \'class\' => App\\Models\\Order::class,',
  '        \'label\' => \'Order\',',
  '        \'grain\' => \'one row per order\',',
  '        \'dimensions\' => [\'status\' => [\'label\' => \'Status\', \'type\' => \'string\']],',
  '        \'measures\' => [',
  '            \'revenue\' => [\'label\' => \'Revenue\', \'aggregate\' => \'sum\', \'column\' => \'total_amount\'],',
  '        ],',
  '    ],',
  '],',
]

/** This site's own report, as it is written in its config/reportshq.ts. */
const REPORT_CODE = [
  '// The one report on reportshq.org, in config/reportshq.ts',
  '{ name: \'Accounts\', slug: \'accounts\', blocks: [',
  '  { kind: \'big_number\', title: \'Total accounts\', x: 0, y: 0, w: 4, h: 3,',
  '    query: { model: \'user\', measure: \'accounts\' } },',
  '  { kind: \'line\', title: \'Signups per day\', x: 4, y: 0, w: 8, h: 6,',
  '    query: { model: \'user\', measure: \'accounts\', time: { key: \'joined\' }, grain: \'day\' } },',
  '  { kind: \'note\', title: \'What this counts\', x: 0, y: 3, w: 4, h: 3 },',
  '  { kind: \'bar\', title: \'Accounts by plan\', x: 0, y: 6, w: 12, h: 4,',
  '    query: { model: \'user\', measure: \'accounts\', dimension: { key: \'plan\' } } },',
  '] }',
]

const REFUSAL_ROWS: RowLine[] = [
  { lead: 'ASK', target: 'revenue per day', result: 'answered', tail: '1 query', tone: 'ok' },
  { lead: 'ASK', target: 'revenue by email', result: 'refused', tail: 'not described', tone: 'warn' },
  { lead: 'ASK', target: 'revenue by product', result: 'refused', tail: 'fans out', tone: 'warn' },
  { lead: 'ASK', target: 'orders by year', result: 'refused', tail: 'not a grain', tone: 'warn' },
  { lead: 'ASK', target: 'orders by status', result: 'answered', tail: '1 query', tone: 'ok' },
]

const EXPORT_ROWS: RowLine[] = [
  { lead: 'CSV', target: 'accounts.csv', result: 'download', tail: 'formula safe', tone: 'accent' },
  { lead: 'XLSX', target: 'accounts.xlsx', result: 'download', tail: 'no dependency', tone: 'accent' },
  { lead: 'MAIL', target: 'Daily, weekly, monthly', result: 'schedule', tail: 'your timezone', tone: 'info' },
]

export const explorerTabs: ExplorerTab[] = [
  {
    id: 'stacks',
    label: 'Stacks',
    icon: 'i-hugeicons-typescript-01',
    title: 'Name what a report may read.',
    lead: 'A description is an allowlist. A column you leave out cannot be asked for, from a block or from a URL.',
    points: ['Measures, time keys and dimensions', 'Currency stays a unit, not a guess', 'Reports kept wherever your app says'],
    href: '/features/integrations',
    panelTitle: 'config/reportshq.ts',
    scroll: true,
    lines: code(STACKS_CODE, highlightTs),
  },
  {
    id: 'laravel',
    label: 'Laravel',
    icon: 'i-hugeicons-php',
    title: 'The same idea, in PHP.',
    lead: 'The Laravel package reads an Eloquent model through the same kind of description, and ships its own tables.',
    points: ['Migrations and an Eloquent store', 'Scheduled email out of the box', 'Filament pages for your panel'],
    href: '/features/integrations',
    panelTitle: 'config/reportshq.php',
    scroll: true,
    lines: code(LARAVEL_CODE, highlightPhp),
  },
  {
    id: 'report',
    label: 'A report',
    icon: 'i-hugeicons-dashboard-square-01',
    title: 'A report is blocks on a grid.',
    lead: 'Twelve columns, each block one question. This is the report this site keeps about its own accounts.',
    points: ['Big numbers, lines, bars and more', 'A note block for what a number means', 'Edited in a file and reviewed'],
    href: '/features/builder',
    // The real viewer, rendering the same thirty-day sample. validate-serve
    // requires the homepage to link it outside the router.
    preview: { href: '/dashboard-preview.webp', label: 'See the viewer, full size' },
    panelTitle: 'config/reportshq.ts',
    scroll: true,
    lines: code(REPORT_CODE, highlightTs),
  },
  {
    id: 'refusals',
    label: 'Refusals',
    icon: 'i-hugeicons-alert-circle',
    title: 'A sentence, never a wrong number.',
    lead: 'When a question cannot be answered correctly, the block says why and the rest of the report still runs.',
    points: ['Undescribed fields are refused', 'Joins that would double count are refused', 'Each block is one query'],
    href: '/features/auto-reports',
    panelTitle: 'Questions asked of order',
    scroll: false,
    lines: rows(REFUSAL_ROWS),
  },
  {
    id: 'exports',
    label: 'Exports',
    icon: 'i-hugeicons-file-export',
    title: 'Take the numbers with you.',
    lead: 'Any report downloads as CSV or XLSX in a shape a spreadsheet can pivot.',
    points: ['Formula characters neutralised', 'XLSX written with no dependency', 'Or on a schedule, in your timezone'],
    href: '/features/exports',
    panelTitle: 'Accounts, exported',
    scroll: false,
    lines: rows(EXPORT_ROWS),
  },
]

// Band: where it runs

export const platformTargets = [
  {
    icon: 'i-hugeicons-typescript-01',
    name: 'Stacks',
    status: 'Source on GitHub',
    body: 'Reports, exports, share links and schedules. Your app decides where they are kept.',
    href: '/features/integrations',
  },
  {
    icon: 'i-hugeicons-php',
    name: 'Laravel',
    status: 'Source on GitHub',
    body: 'The same reports, with its own tables, mail delivery and Filament pages.',
    href: '/features/integrations',
  },
  {
    icon: 'i-hugeicons-database',
    name: 'Your database',
    status: 'SQLite, MySQL, Postgres',
    body: 'Queries run in your app against the tables you already have. Nothing is copied out.',
    href: '/features/self-hosting',
  },
  {
    icon: 'i-hugeicons-square-lock-02',
    name: 'Your licence',
    status: 'Offline',
    body: 'A key is checked on your machine. Leaving it out changes a notice, never a number.',
    href: '/features/self-hosting',
  },
]

// Band: from a model to a report, in six steps

export interface WorkflowStep {
  id: string
  num: string
  title: string
  body: string
  command: string
  commandHtml: string
  paneTitle: string
  output: TimedLine[]
}

function step(id: string, num: string, title: string, body: string, command: string, commandHtml: string, paneTitle: string, list: RowLine[]): WorkflowStep {
  return { id, num, title, body, command, commandHtml, paneTitle, output: rows(list) }
}

export const workflowSteps: WorkflowStep[] = [
  step('source', '01', 'Run it from the source', 'The reporting packages are not on npm or Packagist yet. Until they are, run them from a checkout of the repository.', 'cd packages/stacks && bun test ./tests', highlightCli('cd packages/stacks && bun test ./tests'), 'The repository', [
    { lead: 'DIR', target: 'packages/stacks', result: 'Stacks', tail: '', tone: 'accent' },
    { lead: 'DIR', target: 'packages/laravel', result: 'Laravel', tail: '', tone: 'accent' },
    { lead: 'NPM', target: '@reportshq/stacks 0.1.0', result: 'older', tail: '', tone: 'muted' },
  ]),
  step('describe', '02', 'Describe a model', 'Say which columns are measures, which are dates and which you group by. Nothing else is reachable.', 'revenue: { aggregate: \'sum\', column: \'total\' }', highlightTs('revenue: { aggregate: \'sum\', column: \'total\' }'), 'order, described', [
    { lead: 'MEASURE', target: 'revenue', result: 'sum', tail: 'total', tone: 'ok' },
    { lead: 'TIME', target: 'placed', result: 'created_at', tail: '', tone: 'ok' },
    { lead: 'DIM', target: 'status', result: 'status', tail: '', tone: 'ok' },
  ]),
  step('blocks', '03', 'Place blocks on the grid', 'Each block is one question about one model, laid out on twelve columns.', '{ kind: \'line\', x: 4, y: 0, w: 8, h: 6 }', highlightTs('{ kind: \'line\', x: 4, y: 0, w: 8, h: 6 }'), 'Accounts, on twelve columns', [
    { lead: 'BLOCK', target: 'Total accounts', result: 'number', tail: '4 wide', tone: 'info' },
    { lead: 'BLOCK', target: 'Signups per day', result: 'line', tail: '8 wide', tone: 'info' },
    { lead: 'BLOCK', target: 'What this counts', result: 'note', tail: '4 wide', tone: 'info' },
    { lead: 'BLOCK', target: 'Accounts by plan', result: 'bar', tail: '12 wide', tone: 'info' },
  ]),
  step('refuse', '04', 'Read the refusals', 'A block the description cannot answer correctly gets a sentence. The others still run.', 'dimension: { key: \'email\' }', highlightTs('dimension: { key: \'email\' }'), 'Questions asked of order', [
    { lead: 'ASK', target: 'revenue by email', result: 'refused', tail: '', tone: 'warn' },
    { lead: 'WHY', target: 'not in the description', result: 'status', tail: '', tone: 'muted' },
    { lead: 'ASK', target: 'revenue per day', result: 'answered', tail: '', tone: 'ok' },
  ]),
  step('read', '05', 'Read it in your app', 'Signed-in people get a read-only report page. The API behind it answers only them.', 'GET /reports/accounts', highlightCli('GET /reports/accounts'), 'Who can read it', [
    { lead: 'PAGE', target: '/reports/accounts', result: 'read only', tail: '', tone: 'accent' },
    { lead: 'API', target: '/api/reports/schema', result: 'signed in', tail: '', tone: 'accent' },
    { lead: 'ANON', target: 'no session', result: '401', tail: '', tone: 'muted' },
  ]),
  step('export', '06', 'Export it', 'Download any report as CSV or XLSX, or send its headline numbers on a schedule.', 'GET /api/reports/accounts/download/csv', highlightCli('GET /api/reports/accounts/download/csv'), 'Accounts, exported', [
    { lead: 'CSV', target: 'accounts.csv', result: 'download', tail: '', tone: 'accent' },
    { lead: 'XLSX', target: 'accounts.xlsx', result: 'download', tail: '', tone: 'accent' },
    { lead: 'MAIL', target: 'on a schedule', result: 'daily', tail: '', tone: 'info' },
  ]),
]

// Band: what is included

export const pillars = [
  { icon: 'i-hugeicons-dashboard-square-01', title: 'A report builder', body: 'Twelve columns, drag to move, the keyboard for everything. In both packages.', href: '/features/builder' },
  { icon: 'i-hugeicons-magic-wand-01', title: 'History from day one', body: 'Blocks read the rows you already have, so the first chart covers all of them.', href: '/features/auto-reports' },
  { icon: 'i-hugeicons-package', title: 'Inside your app', body: 'A package and a config file naming your models. Nothing to deploy beside it.', href: '/features/integrations' },
  { icon: 'i-hugeicons-link-04', title: 'Share links', body: 'A link shows one published report and stops working when revoked.', href: '/features/sharing' },
  { icon: 'i-hugeicons-file-export', title: 'CSV and XLSX', body: 'Every report downloads in a shape a spreadsheet can pivot.', href: '/features/exports' },
  { icon: 'i-hugeicons-server-stack-01', title: 'Yours to host', body: 'Public source, no hosted collector, and an offline licence check.', href: '/features/self-hosting' },
  { icon: 'i-hugeicons-alert-circle', title: 'Refuses wrong answers', body: 'A question the description cannot answer correctly gets a sentence.', href: '/docs/concepts' },
  { icon: 'i-hugeicons-tag-01', title: 'One app free', body: 'One installed application free, with unlimited reports.', href: '/pricing' },
]

// Band: questions

export const faqs = [
  {
    question: 'Can I install it today?',
    answer: 'Not from a package manager yet. npm still serves 0.1.0, an earlier event forwarding SDK, and the reporting source in the repository is unpublished. The quickstart shows how to run it from a checkout.',
  },
  {
    question: 'Does my data leave my servers?',
    answer: 'No. Reports run inside your own application, against your own database, and the licence check is offline. There is no hosted collector for reports.',
  },
  {
    question: 'Which databases does it work with?',
    answer: 'SQLite, MySQL and Postgres, in both the Stacks and the Laravel package.',
  },
  {
    question: 'What happens without a licence key?',
    answer: 'The reports still run. A missing or malformed key changes only the notice printed under a report.',
  },
  {
    question: 'What does it refuse to answer?',
    answer: 'Anything outside the description, and any measure a join would count more than once. Each refusal is a sentence naming what was asked, never a wrong number.',
  },
  {
    question: 'Should I use the Stacks or the Laravel package?',
    answer: 'The one your app is written in. Both run the same reports, exports, share links and schedules. The Laravel package also ships its own tables, mail delivery and Filament pages; in Stacks your app says where reports are kept and how a schedule is delivered.',
  },
]

// The timing classes in use

/** Every `cls` value in the scene data, walked rather than listed so a new panel cannot be missed. */
function collectClasses(value: unknown, into: Set<string>): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value)
      collectClasses(item, into)
  }
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if ((key === 'cls' || key === 'messageCls') && typeof item === 'string')
        item.split(/\s+/).forEach(name => into.add(name))
      else
        collectClasses(item, into)
    }
  }
  return into
}

/**
 * The `dl-`, `ch-`, `in-`, `out-` and `to-` classes the page renders, so the
 * stylesheet emits a rule for each of them and for nothing else.
 */
export const timingClasses: string[] = [...collectClasses(
  [editorLines, editorStats, heroBlocks, statusBarRows, phoneRevenue, phoneChange, phoneSpark, phoneNote, explorerTabs, workflowSteps, { cls: `${lineCls} ${barsCls} ${phoneNoteCls}` }],
  new Set<string>(),
)].filter(name => /^(?:dl|ch|in|out|to)-\d+$/.test(name)).sort()
