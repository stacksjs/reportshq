/**
 * Interaction contract, measured in a real browser.
 *
 * Loads every route through the production serve path (`buddy serve`, or
 * BASE_URL when set) in headless Chrome, in light and in dark, and walks every
 * visible link and control. For each one it reads what the browser actually computed rather than
 * what a stylesheet says:
 *
 *   - transition   colour and fill ease over 150ms ease-in-out, the shared
 *                  --t-interactive timing. Crosswind's ease-in-out utility is
 *                  Tailwind's cubic-bezier(0.4, 0, 0.2, 1), so that passes too
 *   - hover        :hover forced through DevTools changes something visible on
 *                  the element or its first descendants
 *   - ghost        a hover that only swaps border-color reads as a snap, not a
 *                  state, so it is reported on its own
 *   - focus        :focus-visible forced draws an outline or a ring, and an
 *                  outline reaches 3:1 against the background behind it
 *   - disabled     a disabled control does not lift or change on hover
 *
 * Elements are grouped by tag and class list, so a table of fifty identical row
 * links is one line. Exit code 1 when any group fails, and when a route shows no
 * control at all: an empty page measures nothing and would pass silently.
 *
 * Why the serve path and not dist/: the auth pages are written as a top-level
 * <template> that only the server renders, so the static build ships them as
 * an inert template and an empty body. Measured from dist, /login, /register,
 * /forgot and /reset passed with nothing on them while reportshq.org showed
 * links that did not answer a hover.
 *
 * /account and /reports show their signed-out state without a session. To
 * walk them signed in, COOKIE takes `name=value` pairs separated by `;`:
 *
 *   BASE_URL=http://127.0.0.1:3000 COOKIE='auth-token=...' ROUTES=/account,/reports bun scripts/validate-interactions.ts
 *
 *   bun run build && bun run interactions:validate
 *   BASE_URL=http://127.0.0.1:3000 bun scripts/validate-interactions.ts
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Every view: home, marketing, auth, account, dashboard, errors. /500 is the error template; /reports/[slug] needs a saved report. */
const DEFAULT_ROUTES = ['/', '/pricing', '/features', '/features/auto-reports', '/features/builder', '/features/exports', '/features/integrations', '/features/self-hosting', '/features/sharing', '/compare', '/compare/build-it-yourself', '/compare/looker-studio', '/compare/metabase', '/use-cases', '/use-cases/agencies', '/use-cases/commerce', '/use-cases/content', '/use-cases/saas-users', '/design-tokens', '/login', '/register', '/forgot', '/reset', '/cli/connect', '/account', '/reports', '/coming-soon', '/404']
const ROUTES = process.env.ROUTES ? process.env.ROUTES.split(',').map(route => route.trim()).filter(Boolean) : DEFAULT_ROUTES
const THEMES = ['light', 'dark'] as const
const VERBOSE = process.argv.includes('--verbose')

interface Group {
  key: string
  count: number
  sample: string
  transition: string
  timings: Set<string>
  hoverChange: string[]
  focus: boolean
  disabled: boolean
  current: boolean
  label: boolean
  ring?: { ratio: number, ring: string, back: string }
}

interface Pending {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? { ...value } : {}
}

class Cdp {
  private id = 0
  private pending = new Map<number, Pending>()

  constructor(private socket: WebSocket) {
    socket.addEventListener('message', (event) => {
      const message = asRecord(JSON.parse(String(event.data)))
      const pending = this.pending.get(Number(message.id))
      if (!pending) return
      this.pending.delete(Number(message.id))
      if (message.error) pending.reject(new Error(String(asRecord(message.error).message)))
      else pending.resolve(message.result)
    })
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
    const id = ++this.id
    return new Promise((resolvePromise, reject) => {
      // Name the command in the error: a bare "Could not find node" from deep in a walk says nothing about where.
      this.pending.set(id, { resolve: resolvePromise, reject: (error: Error) => reject(new Error(`${method}: ${error.message}`)) })
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }

  async evaluate<T>(expression: string): Promise<T> {
    const result = asRecord(await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }))
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
    return asRecord(result.result).value as T
  }
}

function chromePath(): string {
  const found = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
  ].find(candidate => candidate && existsSync(candidate))
  if (!found) throw new Error('Chrome was not found. Set CHROME_PATH.')
  return found
}

// Tags every visible control and returns its index, signature and transition.
const COLLECT = `(() => {
  const selector = 'a[href], button, summary, [role="button"], [role="tab"], input[type="submit"], input[type="button"]'
  const out = []
  let n = 0
  // A label that drives a hidden radio or checkbox is a control in its own
  // right (the homepage's tabs and its pause button are labels).
  const labels = [...document.querySelectorAll('label')].filter(l => getComputedStyle(l).cursor === 'pointer' && !l.closest(selector))
  for (const el of [...document.querySelectorAll(selector), ...labels]) {
    if (el.closest('[aria-hidden="true"], [hidden], template, .skip-link, .sr-only')) continue
    const rect = el.getBoundingClientRect()
    if (rect.width < 2 || rect.height < 2) continue
    const style = getComputedStyle(el)
    if (style.visibility === 'hidden' || style.display === 'none') continue
    if (n >= 600) break
    el.setAttribute('data-ix', String(n))
    // The page you are on, the pressed segment, the open tab, the checked
    // step: already in their final state, so a hover that adds nothing is fine.
    const isCurrent = el.matches('[aria-current]:not([aria-current="false"], [aria-current=""]), [aria-pressed="true"], [aria-selected="true"], .exact-active, .nav-current, .is-on, .is-current, .active') || (el.tagName === 'LABEL' && !!el.control && !!el.control.checked)
    const props = style.transitionProperty.split(',').map(s => s.trim())
    const durations = style.transitionDuration.split(',').map(s => parseFloat(s) * (s.trim().endsWith('ms') ? 1 : 1000))
    const longest = Math.max(...durations)
    // The timing of the colour or fill change, the part of a hover a person
    // reads first. Lists repeat when shorter than transition-property.
    const timings = style.transitionTimingFunction.split(/,(?![^(]*\\))/).map(s => s.trim())
    const paint = props.findIndex(p => ['all', 'color', 'background-color', 'background', 'opacity', 'box-shadow', 'border-color', 'text-decoration-color'].includes(p))
    const timing = paint === -1 ? '' : Math.round(durations[paint % durations.length]) + 'ms ' + timings[paint % timings.length]
    const classes = [...el.classList].filter(c => !/^(nav-current|is-on|is-current|active|exact-active|router-link-active)$/.test(c)).sort().join('.')
    out.push({
      i: n++,
      key: (isCurrent ? 'current ' : '') + el.tagName.toLowerCase() + (classes ? '.' + classes : '') + (el.parentElement ? ' < ' + el.parentElement.tagName.toLowerCase() + (el.parentElement.classList[0] ? '.' + el.parentElement.classList[0] : '') : ''),
      sample: (el.textContent || el.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ').slice(0, 40),
      transition: longest > 0 && !props.includes('none') ? props.slice(0, 4).join(',') + ' ' + Math.round(longest) + 'ms' : '',
      timing,
      disabled: el.matches(':disabled, [aria-disabled="true"]'),
      current: isCurrent,
      label: el.tagName === 'LABEL',
    })
  }
  return out
})()`

// What a user can see change: the element and its first few descendants.
const SNAPSHOT = (i: number): string => `(() => {
  const el = document.querySelector('[data-ix="${i}"]')
  if (!el) return null
  const props = ['color', 'backgroundColor', 'backgroundImage', 'borderTopColor', 'opacity', 'boxShadow', 'transform', 'translate', 'scale', 'textDecorationLine', 'textDecorationColor', 'filter', 'outlineStyle', 'outlineWidth', 'outlineColor']
  const read = node => { const s = getComputedStyle(node); return Object.fromEntries(props.map(p => [p, s[p]])) }
  const nodes = [el, ...el.querySelectorAll('*')].slice(0, 6)
  // The parent's background too: a pointer over the element is over its parent,
  // and a list row commonly tints the whole row rather than the link inside it.
  const up = el.parentElement ? [{ parentBackground: getComputedStyle(el.parentElement).backgroundColor }] : []
  return [...nodes.map(read), ...up]
})()`

// The focused ring against what sits behind it: WCAG 1.4.11 asks 3:1 of a
// focus indicator. The outline is drawn outside the element, so the backdrop
// is the nearest ancestor background, translucent layers composited down to
// the page canvas. Background images are not read.
const RING = (i: number, theme: string): string => `(() => {
  const el = document.querySelector('[data-ix="${i}"]')
  if (!el) return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const rgba = (c) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255] }
  const over = (top, under) => [0, 1, 2].map(k => top[k] * top[3] + under[k] * (1 - top[3])).concat(1)
  const layers = []
  for (let node = el.parentElement; node; node = node.parentElement) {
    const c = rgba(getComputedStyle(node).backgroundColor)
    if (c[3] > 0) layers.push(c)
    if (c[3] >= 1) break
  }
  let back = '${theme}' === 'dark' ? [18, 18, 18, 1] : [255, 255, 255, 1]
  for (const layer of layers.reverse()) back = over(layer, back)
  const ring = over(rgba(getComputedStyle(el).outlineColor), back)
  const lum = c => { const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
  const [hi, lo] = [lum(ring), lum(back)].sort((a, b) => b - a)
  const hex = c => '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('')
  return { ratio: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100, ring: hex(ring), back: hex(back) }
})()`

function diff(before: Array<Record<string, string>>, after: Array<Record<string, string>>, focus = false): string[] {
  const changed = new Set<string>()
  before.forEach((node, index) => {
    for (const [prop, value] of Object.entries(node)) {
      if (!focus && prop.startsWith('outline')) continue
      if (after[index]?.[prop] !== value) changed.add(prop === 'parentBackground' ? 'parent.backgroundColor' : index ? `child.${prop}` : prop)
    }
  })
  return [...changed]
}

/**
 * `buddy serve` on a free port, as production runs it and as
 * scripts/validate-serve.ts does: started in its own process group so the
 * whole tree goes down with it, and ready only once it answers a request,
 * not merely once the port is open.
 */
async function startServe(): Promise<{ origin: string, stop: () => void }> {
  const port = 14000 + Math.floor(Math.random() * 900)
  const proc = spawn('bun', ['node_modules/@stacksjs/buddy/dist/cli.js', 'serve', '--port', String(port)], {
    cwd: process.cwd(),
    detached: true,
    stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, APP_ENV: process.env.APP_ENV || 'development' },
  })
  let stderr = ''
  proc.stderr?.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString('utf8')).slice(-8192) })
  const stop = (): void => {
    try { if (proc.pid) process.kill(-proc.pid, 'SIGKILL') }
    catch { proc.kill('SIGKILL') }
  }
  const origin = `http://127.0.0.1:${port}`
  for (const deadline = Date.now() + 120_000; Date.now() < deadline;) {
    if (proc.exitCode !== null) break
    try {
      await (await fetch(`${origin}/`, { signal: AbortSignal.timeout(10_000) })).arrayBuffer()
      return { origin, stop }
    }
    catch { await Bun.sleep(500) }
  }
  stop()
  throw new Error(`buddy serve did not answer on port ${port}.\n${stderr.split('\n').slice(-15).join('\n')}`)
}

async function main(): Promise<void> {
  const base = process.env.BASE_URL
  const served = base ? undefined : await startServe()
  const origin = base || served!.origin

  const profile = mkdtempSync(join(tmpdir(), 'hq-interactions-'))
  const chrome = Bun.spawn([chromePath(), '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', 'about:blank'], { stdout: 'ignore', stderr: 'ignore' })

  const failures: string[] = []
  try {
    const portFile = join(profile, 'DevToolsActivePort')
    for (let waited = 0; !existsSync(portFile); waited += 100) {
      if (waited > 30_000) throw new Error('Chrome did not open a debugging port.')
      await Bun.sleep(100)
    }
    const port = Number(readFileSync(portFile, 'utf8').split('\n')[0])
    let targets: Array<{ type: string, webSocketDebuggerUrl: string }> = []
    for (let tries = 0; !targets.some(t => t.type === 'page') && tries < 100; tries++) {
      targets = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json()).catch(() => [])
      await Bun.sleep(100)
    }
    const socket = new WebSocket(targets.find(t => t.type === 'page')!.webSocketDebuggerUrl)
    await new Promise(r => socket.addEventListener('open', r, { once: true }))
    const cdp = new Cdp(socket)
    await cdp.send('Page.enable')
    await cdp.send('DOM.enable')
    await cdp.send('CSS.enable')
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })
    for (const pair of (process.env.COOKIE ?? '').split(';').map(part => part.trim()).filter(Boolean)) {
      const at = pair.indexOf('=')
      await cdp.send('Network.setCookie', { name: pair.slice(0, at), value: pair.slice(at + 1), url: origin })
    }

    for (const route of ROUTES) {
      for (const theme of THEMES) {
        await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }, { name: 'prefers-reduced-motion', value: 'no-preference' }] })
        await cdp.send('Page.navigate', { url: `${origin}${route}` })
        for (let i = 0; i < 100; i++) {
          if (await cdp.evaluate<boolean>('document.readyState === "complete"').catch(() => false)) break
          await Bun.sleep(100)
        }
        await Bun.sleep(400)
        // A theme the page stored for itself would beat the emulated scheme.
        await cdp.evaluate(`document.documentElement.setAttribute('data-theme', '${theme}')`)
        const items = await cdp.evaluate<Array<{ i: number, key: string, sample: string, transition: string, timing: string, disabled: boolean, current: boolean, label: boolean }>>(COLLECT)
        if (!items.length) {
          failures.push(`${route} [${theme}]: measured no controls; the page did not render, or rendered empty`)
          continue
        }
        // Transitions are read above; from here on they would only make the
        // forced states report their starting frame.
        await cdp.evaluate(`(() => { const s = document.createElement('style'); s.textContent = '*, *::before, *::after { transition: none !important; animation-play-state: paused !important; }'; document.head.appendChild(s) })()`)
        const root = async (): Promise<number> => Number(asRecord(asRecord(await cdp.send('DOM.getDocument', { depth: 0 })).root).nodeId)
        let rootId = await root()
        const groups = new Map<string, Group>()
        for (const item of items) {
          const selector = `[data-ix="${item.i}"]`
          // A page that swaps its whole document mid-walk leaves the root id stale.
          const found = asRecord(await cdp.send('DOM.querySelector', { nodeId: rootId, selector }).catch(async () => {
            rootId = await root()
            return cdp.send('DOM.querySelector', { nodeId: rootId, selector }).catch(() => ({}))
          }))
          const nodeId = Number(found.nodeId)
          if (!nodeId) continue
          // A signed-in page can re-render while it is walked (a poll, a live
          // count), taking the node with it. That element is skipped, not
          // failed: it is measured again on the next theme or the next run.
          try {
            const before = await cdp.evaluate<Array<Record<string, string>>>(SNAPSHOT(item.i))
            // Hover the parent with it, as a real pointer does.
            await cdp.evaluate(`document.querySelector('[data-ix="${item.i}"]')?.parentElement?.setAttribute('data-ix-up', '${item.i}')`)
            const parentId = Number(asRecord(await cdp.send('DOM.querySelector', { nodeId: rootId, selector: `[data-ix-up="${item.i}"]` }).catch(() => ({}))).nodeId)
            if (parentId) await cdp.send('CSS.forcePseudoState', { nodeId: parentId, forcedPseudoClasses: ['hover'] })
            await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] })
            const hovered = await cdp.evaluate<Array<Record<string, string>>>(SNAPSHOT(item.i))
            if (parentId) await cdp.send('CSS.forcePseudoState', { nodeId: parentId, forcedPseudoClasses: [] })
            await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['focus', 'focus-visible'] })
            const focused = await cdp.evaluate<Array<Record<string, string>>>(SNAPSHOT(item.i))
            await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] })
            const focusChange = diff(before, focused, true)
            const ring = focused[0].outlineStyle !== 'none' && Number.parseFloat(focused[0].outlineWidth) > 0
            await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['focus', 'focus-visible'] })
            const seen = ring && !item.label ? await cdp.evaluate<{ ratio: number, ring: string, back: string } | null>(RING(item.i, theme)) : null
            await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] })
            const focus = item.label || ring || focusChange.includes('boxShadow') || focusChange.some(p => p.startsWith('outline'))
            const group = groups.get(item.key) || { key: item.key, count: 0, sample: item.sample, transition: item.transition, timings: new Set<string>(), hoverChange: [], focus, disabled: item.disabled, current: item.current, label: item.label }
            // A group passes when any member shows it: the first of a row of
            // tabs is often the selected one, which rightly does not change.
            group.hoverChange = [...new Set([...group.hoverChange, ...diff(before, hovered)])]
            group.focus = group.focus && focus
            if (seen && (!group.ring || seen.ratio < group.ring.ratio)) group.ring = seen
            group.transition = group.transition || item.transition
            if (item.timing) group.timings.add(item.timing)
            group.count++
            groups.set(item.key, group)
          }
          catch (error) {
            if (!/Could not find node|Cannot read properties of (undefined|null)|No node with given id/.test(String((error as Error).message)))
              throw error
          }
        }

        if (!groups.size) {
          failures.push(`${route} [${theme}]: every control re-rendered away before it could be measured`)
          continue
        }

        for (const group of groups.values()) {
          const problems: string[] = []
          const top = group.hoverChange.filter(p => !p.startsWith('child.'))
          if (group.disabled) {
            if (top.some(p => ['transform', 'translate', 'scale', 'boxShadow', 'backgroundColor'].includes(p))) problems.push(`disabled but hover changes ${top.join(',')}`)
          }
          else {
            if (!group.transition) problems.push('no transition')
            const off = [...group.timings].filter(t => !/^150ms (ease-in-out|cubic-bezier\(0\.42, 0, 0\.58, 1\)|cubic-bezier\(0\.4, 0, 0\.2, 1\))$/.test(t))
            if (off.length) problems.push(`eases over ${off.join(' / ')}, not 150ms ease-in-out`)
            if (!group.hoverChange.length && !group.current) problems.push('hover changes nothing')
            else if (!group.current && group.hoverChange.every(p => p === 'borderTopColor')) problems.push('hover only swaps border-color')
            if (!group.focus) problems.push('no focus-visible ring')
            else if (group.ring && group.ring.ratio < 3) problems.push(`focus ring ${group.ring.ring} on ${group.ring.back} is ${group.ring.ratio}:1, under 3:1`)
          }
          const line = `${route} [${theme}] ${group.key} x${group.count} "${group.sample}"`
          if (problems.length) failures.push(`${line}: ${problems.join('; ')}`)
          else if (VERBOSE) console.log(`ok  ${line}: ${group.transition} | ${group.hoverChange.join(',')}`)
        }
      }
    }
    socket.close()
  }
  finally {
    chrome.kill()
    served?.stop()
    rmSync(profile, { recursive: true, force: true })
  }

  if (failures.length) {
    console.log(failures.join('\n'))
    console.log(`\n${failures.length} interaction group(s) failed.`)
    process.exit(1)
  }
  console.log(`Interactions OK on ${ROUTES.length} route(s), light and dark.`)
}

await main()
