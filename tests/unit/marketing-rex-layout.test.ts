/**
 * The Rex-style homepage: server-side highlighting, the scene's timing data,
 * and the CSS contract index.stx relies on.
 *
 * The homepage ships no script of its own. Tabs, the step accordion and
 * Play/Pause are radios and a checkbox that resources/data/home-css.ts drives
 * with `:checked` sibling selectors, so an id that drifts between the data,
 * the markup and the stylesheet breaks a control silently. These tests pin
 * that contract, the line budgets that keep the panes from clipping, the
 * claims the story makes about the packages, and the no-dash rule.
 */
import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Registry, SemanticError } from '@reportshq/stacks'
import theme from '../../config/css'
import { reports } from '../../config/reportshq'
import { loadCssEngine } from '../../node_modules/@stacksjs/stx/dist/dev-server/ts-css.js'
import { mergeCssConfig } from '../../node_modules/@stacksjs/stx/dist/ts-css-config.js'
import { pagesIn } from '../../app/Marketing/pages'
import { escapeHtml, highlightCli, highlightPhp, highlightRow, highlightTs, visibleText } from '../../resources/data/highlight'
import {
  BEATS,
  blockTone,
  editorLines,
  editorStats,
  explorerTabs,
  faqs,
  heroBlocks,
  heroSnippet,
  LEFT_BUDGET,
  ordersTotal,
  phoneNote,
  phoneRevenue,
  pillars,
  platformTargets,
  revenueLabel,
  RIGHT_BUDGET,
  samplePeriod,
  sampleSeries,
  statusBars,
  timed,
  timingClasses,
  typingDuration,
  workflowSteps,
} from '../../resources/data/home'
import { HOME_STEP_IDS, HOME_TAB_IDS } from '../../resources/data/home-css'

const ROOT = join(import.meta.dir, '../..')
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8')
const INDEX = read('resources/views/index.stx')
const PAGE = INDEX.slice(INDEX.indexOf('</script>'))
const CSS = ((theme as { preflights?: { getCSS: () => string }[] }).preflights ?? []).map(p => p.getCSS()).join('\n')
const HOME_START = CSS.indexOf('.home-bento {')
const DASHES = /[\u2013\u2014]/

async function generate(markup: string): Promise<string> {
  const engine = await loadCssEngine()
  if (!engine?.extractClasses)
    throw new Error('The installed STX CSS engine is required')
  const merged = mergeCssConfig(engine.defaultConfig || engine.config, theme)
  const generator = new engine.CSSGenerator(merged.config)
  for (const name of [...engine.extractClasses(markup)])
    generator.generate(name)
  return generator.toCSS(false, false)
}

/** The description the hero types, as an object the registry accepts. */
const HERO_MODEL = {
  order: {
    table: 'orders',
    measures: {
      revenue: { aggregate: 'sum' as const, column: 'total', unit: 'currency' as const },
      orders: { aggregate: 'count' as const },
    },
    time: { placed: 'created_at' },
    dimensions: { status: 'status' },
  },
}

describe('server-side highlighting', () => {
  test('escapes markup before it is wrapped', () => {
    expect(escapeHtml('<a href="x">&</a>')).toBe('&lt;a href="x"&gt;&amp;&lt;/a&gt;')
    expect(highlightCli('echo "<script>"')).not.toContain('<script>')
    expect(highlightTs('const a = "<b>"')).not.toContain('<b>')
    expect(highlightPhp('\'a\' => "<b>"')).not.toContain('<b>')
    expect(highlightRow({ lead: '<i>', target: '<b>', result: '&', tail: '', tone: 'ok' })).not.toMatch(/<i>|<b>/)
  })

  test('the visible text survives highlighting unchanged', () => {
    for (const line of [heroSnippet, 'cd packages/stacks && bun test ./tests', 'GET /api/reports/accounts/download/csv'])
      expect(visibleText(highlightCli(line))).toBe(line)
    for (const line of ['        \'class\' => App\\Models\\Order::class,', '// config/reportshq.php', '\'models\' => ['])
      expect(visibleText(highlightPhp(line)).replace(/&gt;/g, '>')).toBe(line)
    for (const line of editorLines)
      expect(line.text.length).toBeGreaterThan(0)
  })

  test('tokens get their classes', () => {
    expect(highlightCli(heroSnippet)).toContain('<span class="tok-cmd">gh</span>')
    const php = highlightPhp('\'class\' => App\\Models\\Order::class,')
    expect(php).toContain('<span class="tok-str">\'class\'</span>')
    expect(highlightPhp('// config/reportshq.php')).toContain('<span class="tok-com">')
    expect(highlightTs('export const models = {')).toContain('<span class="tok-cmd">export</span>')
  })
})

describe('scene timing', () => {
  test('typing time scales with length and stays within bounds', () => {
    expect(typingDuration(1)).toBe(260)
    expect(typingDuration(200)).toBe(900)
    const line = timed('hello', 120)
    expect(line.chars).toBe(5)
    // Delays run on 100ms steps, rounded up so nothing starts early.
    expect(line.delayMs).toBe(200)
    expect(line.cls).toBe('dl-2 ch-5')
  })

  test('every timing class has a rule, and the rule says what the data meant', () => {
    expect(timingClasses.length).toBeGreaterThan(20)
    for (const name of timingClasses)
      expect({ name, ruled: CSS.includes(`.${name} {`) }).toEqual({ name, ruled: true })
    expect(CSS).toContain('.dl-4 { --delay: 400ms; }')
    const first = editorLines[0]
    expect(CSS).toContain(`.ch-${first.chars} { --chars: ${first.chars}; --dur: ${first.durMs}ms; }`)
    expect(CSS).toContain('.to-100 { --to: 100%; }')
    for (const line of editorLines)
      expect(line.cls).toBe(`dl-${line.delayMs / 100} ch-${line.chars}`)
  })

  test('each editor line finishes typing before the next one starts', () => {
    for (let i = 1; i < editorLines.length; i++)
      expect(editorLines[i - 1].delayMs + editorLines[i - 1].durMs).toBeLessThanOrEqual(editorLines[i].delayMs)
  })

  test('the story runs in order: revenue, orders, time, status, then the refusal', () => {
    const order = [BEATS.revenue, BEATS.orders, BEATS.time, BEATS.status, BEATS.refused]
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    // A block answers only after the line that makes it answerable has been typed.
    const typed = (start: string) => {
      const line = editorLines.find(entry => entry.text.trimStart().startsWith(start))!
      return line.delayMs + line.durMs
    }
    expect(BEATS.revenue).toBeGreaterThan(typed('column:'))
    expect(BEATS.orders).toBeGreaterThan(typed('orders:'))
    expect(BEATS.time).toBeGreaterThan(typed('time:'))
    expect(BEATS.status).toBeGreaterThan(typed('dimensions:'))
    expect(BEATS.refused).toBeGreaterThan(editorLines.at(-1)!.delayMs + editorLines.at(-1)!.durMs)
  })

  test('the figures under the editor end where the report ends', () => {
    const final = (label: string) => editorStats.find(stat => stat.label === label)!.states.at(-1)!
    expect(final('Measures')).toMatchObject({ label: '2', inMs: BEATS.orders })
    expect(final('Blocks answered')).toMatchObject({ label: '4 of 5', inMs: BEATS.status })
    expect(final('Refused')).toMatchObject({ label: '1', inMs: BEATS.refused })
  })

  test('the phone and the desktop report agree, on the same clock', () => {
    expect(phoneRevenue.map(state => [state.label, state.inMs])).toEqual(heroBlocks.revenue.value.map(state => [state.label, state.inMs]))
    expect(phoneNote[0].delayMs).toBeGreaterThan(BEATS.refused)
  })

  test('a block badge is coloured by what it says', () => {
    expect(blockTone('Refused')).toBe('refused')
    expect(blockTone('Waiting')).toBe('wait')
    expect(blockTone('4 of 5')).toBe('ok')
    expect(heroBlocks.refused.status.map(state => state.tone)).toEqual(['wait', 'refused'])
  })

  test('left-pane lines fit 44 characters and right-pane lines fit 28', () => {
    const left = [...editorLines, ...workflowSteps.flatMap(step => step.output)]
    const right = [...phoneNote, { text: samplePeriod }]
    for (const line of left) expect({ line: line.text, over: line.text.length > LEFT_BUDGET }).toEqual({ line: line.text, over: false })
    for (const line of right) expect({ line: line.text, over: line.text.length > RIGHT_BUDGET }).toEqual({ line: line.text, over: false })
  })
})

describe('the story is what the packages do', () => {
  test('the description the hero types is one the registry accepts', () => {
    const registry = new Registry(HERO_MODEL)
    expect(registry.measure('order', 'revenue').aggregate).toBe('sum')
    expect(registry.dimension('order', 'status')).toBe('status')
    expect(registry.time('order', 'placed')).toBe('created_at')
    const typed = editorLines.map(line => line.text).join('\n')
    for (const fragment of ['table: \'orders\'', 'aggregate: \'sum\'', 'column: \'total\'', 'unit: \'currency\'', 'aggregate: \'count\'', 'placed: \'created_at\'', 'status: \'status\''])
      expect(typed).toContain(fragment)
  })

  test('the refusal is the registry\'s own sentence, word for word', () => {
    const registry = new Registry(HERO_MODEL)
    let message = ''
    try {
      registry.dimension('order', 'email')
    }
    catch (error) {
      expect(error).toBeInstanceOf(SemanticError)
      message = (error as Error).message
    }
    expect(message).toBe(heroBlocks.refused.message)
  })

  test('the figures are the fixed sample, and the report says so', () => {
    const series = sampleSeries()
    expect(series).toHaveLength(30)
    expect(sampleSeries()).toEqual(series)
    expect(revenueLabel).toBe(`$${series.reduce((sum, value) => sum + value, 0).toLocaleString('en-US')}`)
    expect(ordersTotal).toBe(statusBars.reduce((sum, bar) => sum + bar.value, 0))
    expect(PAGE).toContain('sample data')
    expect(PAGE).toContain('Sample data')
    expect(samplePeriod).toBe('17 Jul to 15 Aug, by day')
  })

  test('the report tab is this site\'s own Accounts report, block for block', () => {
    const tab = explorerTabs.find(entry => entry.id === 'report')!.lines.map(line => line.text).join('\n')
    const accounts = reports.find(report => report.slug === 'accounts')!
    for (const block of accounts.blocks)
      expect(tab).toContain(`kind: '${block.kind}', title: '${block.title}', x: ${block.x}, y: ${block.y}, w: ${block.w}, h: ${block.h}`)
    const step = workflowSteps.find(entry => entry.id === 'blocks')!.output.map(line => line.text).join('\n')
    for (const block of accounts.blocks)
      expect(step).toContain(block.title)
  })

  test('the export and read routes are the ones the package describes and this app mounts', () => {
    expect(read('packages/stacks/src/http/routes.ts')).toContain('path: \'/{slug}/download/{format}\'')
    expect(read('packages/stacks/src/http/routes.ts')).toContain('path: \'/schema\'')
    expect(read('routes/reports.ts')).toContain('reportRoutes(reportHandlers)')
    expect(existsSync(join(ROOT, 'resources/views/reports/[slug].stx'))).toBe(true)
  })

  test('the install answer matches the quickstart: nothing on a registry installs this yet', () => {
    expect(read('docs/quickstart.md')).toContain('The published 0.1.0 packages predate the reporting API shown here.')
    expect(faqs[0].question).toBe('Can I install it today?')
    expect(faqs[0].answer).toContain('0.1.0')
    // So the hero never types an install command as if it works.
    const scene = JSON.stringify([editorLines, heroSnippet, workflowSteps.map(step => step.command)])
    expect(scene).not.toMatch(/bun add|composer require/)
  })

  test('both packages have share links and schedules; Laravel adds mail and Filament', () => {
    expect(existsSync(join(ROOT, 'packages/stacks/src/shares.ts'))).toBe(true)
    expect(existsSync(join(ROOT, 'packages/stacks/src/schedules.ts'))).toBe(true)
    expect(existsSync(join(ROOT, 'packages/laravel/src/Mail/ScheduledReport.php'))).toBe(true)
    expect(existsSync(join(ROOT, 'packages/laravel/src/Filament'))).toBe(true)
    const copy = JSON.stringify([platformTargets, pillars, explorerTabs.map(tab => [tab.points, tab.lead]), faqs])
    expect(copy).not.toMatch(/In Laravel, a link|Laravel only/)
  })

  test('a missing licence key changes a notice, never a number', () => {
    expect(read('packages/stacks/src/license.ts')).toContain('rhq_lic_')
    expect(faqs.find(item => item.question.includes('licence'))!.answer).toContain('notice')
  })
})

describe('the CSS-only controls', () => {
  test('explorer tabs match the ids the stylesheet styles', () => {
    expect(explorerTabs.map(tab => tab.id)).toEqual([...HOME_TAB_IDS])
    for (const id of HOME_TAB_IDS)
      expect(CSS).toContain(`#it-${id}:checked ~ .tabs-ui .tab-panel[data-tab="${id}"]`)
  })

  test('steps match the ids the stylesheet styles', () => {
    expect(workflowSteps.map(step => step.id)).toEqual([...HOME_STEP_IDS])
    expect(workflowSteps.map(step => step.num)).toEqual(['01', '02', '03', '04', '05', '06'])
    for (const id of HOME_STEP_IDS)
      expect(CSS).toContain(`#wf-${id}:checked ~ .wf-grid .wf-out[data-step="${id}"]`)
  })

  test('the markup renders the radios before the UI they drive', () => {
    expect(PAGE.indexOf('id="it-{{ tab.id }}"')).toBeLessThan(PAGE.indexOf('<div class="tabs-ui">'))
    expect(PAGE.indexOf('id="wf-{{ step.id }}"')).toBeLessThan(PAGE.indexOf('<div class="wf-grid">'))
    expect(PAGE.indexOf('id="hero-pause"')).toBeLessThan(PAGE.indexOf('hero-desktop-card'))
  })

  test('Play/Pause pauses both the desktop and the phone pane', () => {
    expect(CSS).toMatch(/\.hero-pause-input:checked ~ \.hero-backdrop \*[^{]*\{[^}]*animation-play-state:\s*paused/)
    expect(PAGE).toContain('class="bento-pane hero-backdrop hero-desktop-card"')
    expect(PAGE).toContain('class="bento-pane hero-backdrop hero-phone-card"')
  })

  test('reduced motion shows the finished report and hides the pause control', () => {
    const block = CSS.slice(CSS.indexOf('@media (prefers-reduced-motion: reduce)', HOME_START))
    expect(block).toMatch(/\.typed \{\s*animation: none;/)
    expect(block).toContain('.hero-pause-btn { display: none; }')
    expect(block).toContain('.phone-note { animation: none; }')
    expect(block).toContain('.line-chart, .phone-spark, .bars, .bar-fill, .block-message { animation: none; clip-path: none; }')
  })

  test('a typed line rests on its finished state, not on the animation fill', () => {
    const start = CSS.indexOf('  .typed {', HOME_START)
    const rule = CSS.slice(start, CSS.indexOf('}', start))
    expect(rule).not.toContain('clip-path: inset(0 100%')
    expect(rule).toContain('backwards')
    expect(rule).not.toMatch(/\bboth\b|\bforwards\b/)
  })

  test('every rule is scoped to the page that renders the bento', () => {
    expect(read('resources/data/home-css.ts')).toContain('export const HOME = \'html:has(.home-bento)\'')
    const body = CSS.slice(CSS.indexOf('@keyframes home-term-type'))
    const tops = [...body.matchAll(/^(\S[^\n{]*)\{/gm)].map(m => m[1].trim()).filter(sel => !sel.startsWith('@keyframes') && !/^(?:from|to|\d)/.test(sel))
    expect(tops.filter(sel => !sel.startsWith('html:has(.home-bento)') && !sel.startsWith('@media'))).toEqual([])
    expect(PAGE).toContain('<main id="main" class="home-bento">')
  })

  test('the floating header is the shared nav, revealed by the page\'s scroll', () => {
    expect(read('resources/partials/SiteNav.stx')).toMatch(/<header class="[^"]*\bsite-nav\b/)
    expect(CSS).toMatch(/\.site-nav \{\s*position: fixed;[^}]*animation-timeline: scroll\(root block\);/)
    expect(CSS).toMatch(/\.site-nav:focus-within \{\s*animation: none;/)
  })

  test('code panels scroll inside their card instead of wrapping', () => {
    expect(CSS).toMatch(/\.term-scroll \{ overflow-x: auto; \}/)
    expect(PAGE).toContain('class="term-body term-scroll" tabindex="0" aria-label="{{ tab.panelTitle }}"')
    expect(explorerTabs.filter(tab => tab.scroll).map(tab => tab.id)).toEqual(['stacks', 'laravel', 'report'])
  })

  test('code reads as typed, without arrow ligatures', () => {
    expect(CSS).toMatch(/\.term-surface \*, \.hero-snippet, \.hero-snippet \*, \.wf-command, \.wf-command \* \{\s*font-variant-ligatures: none;/)
  })
})

describe('first paint stays cheap and readable', () => {
  test('offscreen bands and the stacked hero panes skip rendering', () => {
    expect(CSS).toMatch(/#how, #steps \{\s*content-visibility: auto;\s*contain-intrinsic-size: auto \d+px;/)
    expect(CSS).toMatch(/\.hero-desktop-card, \.hero-phone-card \{\s*content-visibility: auto;/)
  })

  test('no text animation fades, so a mid-animation contrast sample still passes', () => {
    for (const name of ['home-term-line', 'home-state-in', 'home-state-out', 'home-card-in', 'home-wipe']) {
      const start = CSS.indexOf(`@keyframes ${name} {`)
      expect(start).toBeGreaterThan(-1)
      const block = CSS.slice(start, CSS.indexOf('\n}', start))
      expect({ name, fades: block.includes('opacity') }).toEqual({ name, fades: false })
    }
  })

  test('the wallpaper has a solid base color for contrast checks', () => {
    expect(CSS).toMatch(/\.hero-backdrop \{[^}]*linear-gradient[^}]*background-color: #2a3aa8;/)
  })

  test('light is the default and dark follows the same switches as the app', () => {
    expect(CSS).toContain('--bento-canvas: #e6e8ef')
    expect(CSS).toContain('@media (prefers-color-scheme: dark) {\n  html:has(.home-bento):not([data-theme="light"]) {')
    expect(CSS).toContain('html:has(.home-bento)[data-theme="dark"] {')
  })

  test('the accent is the app\'s cobalt in both themes', () => {
    expect(CSS).toContain('--home-accent: #3a4fd0;')
    expect(CSS).toContain('--home-accent: #8fa2ff;')
  })
})

describe('the page contract', () => {
  test('no style attribute: timing reaches the page as classes (stx rule 11.5)', () => {
    expect(PAGE).not.toContain('style=')
  })

  test('internal links go through the router, docs links leave it', () => {
    expect(PAGE).toContain('<StxLink to="/use-cases">')
    expect(PAGE).toContain('<StxLink to="/compare/{{ rival.slug }}"')
    expect(PAGE).toContain('href="/docs" data-no-router')
    expect(PAGE).toContain('href="/docs/quickstart" data-no-router')
  })

  test('no client script of its own, only the structured data', () => {
    expect(INDEX).not.toContain('<script client>')
    expect(PAGE.match(/<script/g)).toHaveLength(1)
    expect(PAGE).toContain('<script type="application/ld+json">{!! structuredData !!}</script>')
    expect(INDEX).not.toContain('preview-charts.js')
  })

  test('keeps the title, the phrase the smoke test looks for, and the canonical URL', () => {
    expect(INDEX).toContain('title: \'ReportsHQ: reports that build themselves\'')
    expect(INDEX).toContain('canonical: siteUrl')
    expect(PAGE).toContain('Reports that build themselves')
    expect(read('scripts/smoke-deployment.ts')).toContain('homeText: \'Reports that build themselves\'')
  })

  test('the FAQ is also structured data, from the same list', () => {
    expect(INDEX).toContain('\'@type\': \'FAQPage\'')
    expect(PAGE).toContain('@foreach(faqs as item)')
    expect(faqs.length).toBeGreaterThan(3)
  })

  test('every internal link leads to a page or a doc that exists', () => {
    const marketing = new Set(['features', 'use-cases', 'compare'].flatMap(group => pagesIn(group as 'features').map(page => `/${group}/${page.slug}`)))
    const hrefs = [...pillars.map(p => p.href), ...explorerTabs.map(t => t.href), ...platformTargets.map(t => t.href)]
    for (const href of hrefs) {
      const exists = href.startsWith('/docs/') ? existsSync(join(ROOT, `docs/${href.slice(6)}.md`)) : href === '/pricing' || marketing.has(href)
      expect({ href, exists }).toEqual({ href, exists: true })
    }
    expect(existsSync(join(ROOT, 'docs/quickstart.md'))).toBe(true)
  })

  test('links the real viewer, full size, outside the router, as validate-serve requires', () => {
    expect(explorerTabs.find(tab => tab.id === 'report')!.preview).toEqual({ href: '/dashboard-preview.webp', label: 'See the viewer, full size' })
    expect(PAGE).toContain('href="{{ tab.preview.href }}" data-no-router')
    expect(existsSync(join(ROOT, 'public/dashboard-preview.webp'))).toBe(true)
  })

  test('the shared footer keeps a surface its small text was tuned for', () => {
    expect(CSS).toContain('.home-shell footer { background: var(--bento-pane); }')
  })

  test('no em or en dashes in the homepage, its data, its stylesheet or this file', () => {
    for (const path of ['resources/views/index.stx', 'resources/data/home.ts', 'resources/data/highlight.ts', 'resources/data/home-css.ts', 'tests/unit/marketing-rex-layout.test.ts'])
      expect({ path, dash: DASHES.test(read(path)) }).toEqual({ path, dash: false })
  })
})

describe('icon CSS', () => {
  test('the hugeicons the page and its scene data use generate', async () => {
    const source = INDEX + read('resources/data/home.ts')
    const icons = [...new Set([...source.matchAll(/i-hugeicons-[a-z0-9-]+/g)].map(m => m[0]))]
    expect(icons.length).toBeGreaterThan(10)
    const css = await generate(`<i class="${icons.join(' ')}"></i>`)
    expect(icons.filter(icon => !css.includes(icon))).toEqual([])
  })
})
