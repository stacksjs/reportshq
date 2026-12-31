/**
 * The interaction contract: every link and control eases between states over
 * 150ms ease-in-out, buttons answer a hover with more than a border swap, and
 * nothing moves for someone who asked for reduced motion.
 *
 * This file reads the stylesheets as written and expands the link shortcuts
 * through the installed engine. scripts/validate-interactions.ts is the other
 * half: it loads the build in Chrome and measures what each control actually
 * computes on hover and focus, light and dark.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, test } from 'bun:test'
import theme from '../../config/css'
import { HOME_CSS } from '../../resources/data/home-css'
import { INTERACTION_CSS, INTERACTION_SHORTCUTS, INTERACTIVE } from '../../resources/data/interaction-css'
// The installed STX package does not export these subpaths by bare specifier.
import { loadCssEngine } from '../../node_modules/@stacksjs/stx/dist/dev-server/ts-css.js'
import { mergeCssConfig } from '../../node_modules/@stacksjs/stx/dist/ts-css-config.js'

const flat = (s: string) => s.replace(/\s+/g, ' ').trim()
const preflights = (): string[] => ((theme as { preflights?: { getCSS: () => string }[] }).preflights ?? []).map(entry => entry.getCSS())

/** The body of the first rule whose selector is exactly `selector`. */
function rule(css: string, selector: string): string {
  const flatCss = flat(css)
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(`(?:^|[{};]|\\*/) ?${escaped} \\{([^}]*)\\}`).exec(flatCss)
  return match ? match[1] : ''
}

/** Every `@media (prefers-reduced-motion: no-preference) { ... }` body, joined. */
function motionBlocks(css: string): string {
  const out: string[] = []
  const flatCss = flat(css)
  let at = flatCss.indexOf('@media (prefers-reduced-motion: no-preference)')
  while (at >= 0) {
    let depth = 0
    let i = flatCss.indexOf('{', at)
    const start = i
    for (; i < flatCss.length; i++) {
      if (flatCss[i] === '{') depth++
      else if (flatCss[i] === '}' && --depth === 0) break
    }
    out.push(flatCss.slice(start, i))
    at = flatCss.indexOf('@media (prefers-reduced-motion: no-preference)', i)
  }
  return out.join(' ')
}

async function generate(markup: string): Promise<string> {
  const engine = await loadCssEngine()
  if (!engine?.extractClasses)
    throw new Error('The installed STX CSS engine is required')
  const merged = mergeCssConfig(engine.defaultConfig || engine.config, theme)
  const generator = new engine.CSSGenerator(merged.config)
  for (const name of [...engine.extractClasses(markup)])
    generator.generate(name)
  return flat(generator.toCSS(false, false))
}

describe('the shared interaction layer', () => {
  test('is registered as a preflight, ahead of the sheets that refine it', () => {
    const list = preflights()
    const at = list.indexOf(INTERACTION_CSS)
    expect(at).toBeGreaterThanOrEqual(0)
    expect(at).toBeLessThan(list.indexOf(HOME_CSS))
  })

  test('declares the shared 150ms ease-in-out token', () => {
    expect(flat(INTERACTION_CSS)).toContain('html { --t-interactive: 150ms ease-in-out; }')
  })

  test('eases every paint property on every control, at zero specificity', () => {
    const body = rule(INTERACTION_CSS, `:where(${INTERACTIVE})`)
    for (const prop of ['color', 'background-color', 'border-color', 'opacity', 'box-shadow', 'text-decoration-color', 'translate', 'scale'])
      expect(body).toContain(prop)
    expect(body).toContain('transition-duration: 150ms')
    expect(body).toContain('transition-timing-function: ease-in-out')
    // Layout properties never animate.
    for (const prop of ['width', 'height', 'margin', 'padding', 'top', 'left'])
      expect(body).not.toMatch(new RegExp(`[ ,:]${prop}[,;]`))
  })

  test('draws a focus ring wherever a rule has not drawn its own', () => {
    expect(flat(INTERACTION_CSS)).toContain(`:where(${INTERACTIVE}, input, select, textarea):focus-visible { outline: 2px solid var(--focus-ring, var(--accent, currentColor)); outline-offset: 2px; }`)
  })

  test('keeps a disabled control still under the pointer', () => {
    const css = flat(INTERACTION_CSS)
    expect(css).toContain(':is(:disabled, [aria-disabled="true"]) { cursor: not-allowed; }')
    expect(css).toContain(':is(:disabled, [aria-disabled="true"]):is(:hover, :active) { translate: none !important; scale: none !important; filter: none !important; }')
  })

  test('moves nothing outside a no-preference block, and narrows to fades under reduce', () => {
    const css = flat(INTERACTION_CSS)
    const moves = (css.match(/translate: (?!none)[^;]+;/g) ?? []).length
    const gated = (motionBlocks(INTERACTION_CSS).match(/translate: (?!none)[^;]+;/g) ?? []).length
    expect(moves).toBe(gated)
    expect(css).toContain(`@media (prefers-reduced-motion: reduce) { :where(${INTERACTIVE}) { transition-property: color, background-color, border-color, opacity, box-shadow, text-decoration-color; } }`)
  })

  test('the link shortcuts expand to unlayered utilities that fade the underline', async () => {
    expect(Object.keys(INTERACTION_SHORTCUTS).sort()).toEqual(['link-fade', 'link-quiet', 'link-underline'])
    const css = await generate('<a class="link-underline" href="#">a</a><a class="link-quiet" href="#">b</a><a class="link-fade" href="#">c</a>')
    expect(css).toContain('text-decoration-color: color-mix(in srgb,currentColor 40%,transparent)')
    expect(css).toMatch(/:hover[^{]*\{ ?text-decoration-color: currentColor/)
    expect(css).toMatch(/:hover[^{]*\{ ?opacity: 0\.85/)
    expect(css).not.toContain('@layer')
  })
})

describe('the button flavours in the views', () => {
  test('a solid call to action deepens, glows, lifts and presses, never while disabled', async () => {
    const css = await generate('<a class="cta-solid" href="#">a</a>')
    expect(css).toContain('.cta-solid:not(:disabled):hover { background-color: color-mix(in srgb,var(--accent) 88%,#000);')
    expect(css).toContain('--tc-shadow: 0 8px 22px -10px color-mix(in srgb,var(--accent) 70%,transparent);')
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{ \.cta-solid:not\(:disabled\):hover \{ translate: 0 -1px; \}/)
    expect(css).toContain('.cta-solid:not(:disabled):active { translate: 0 0; scale: 0.985; }')
  })

  test('an outline call to action fills and casts a shadow, not just a new border', async () => {
    const css = await generate('<a class="cta-outline" href="#">a</a>')
    expect(css).toContain('.cta-outline:not(:disabled):hover { background-color: color-mix(in srgb,var(--text) 5%,transparent);')
    expect(css).toContain('--tc-shadow: 0 6px 18px -12px rgba(0,0,0,0.45);')
  })

  test('linked cards tint and lift their shadow', async () => {
    const css = await generate('<a class="card-hover" href="#">a</a>')
    expect(css).toContain('.card-hover:hover { background-color: color-mix(in srgb,var(--text) 3%,var(--panel));')
  })

  test('every accent call to action and bordered control in the views carries a flavour', () => {
    const walk = (dir: string): string[] => readdirSync(dir).flatMap(name => {
      const path = `${dir}/${name}`
      return statSync(path).isDirectory() ? walk(path) : path.endsWith('.stx') ? [path] : []
    })
    const bare: string[] = []
    for (const file of walk('resources')) {
      for (const match of readFileSync(file, 'utf8').matchAll(/class="([^"]*)"/g)) {
        const words = match[1].split(/\s+/)
        if (match[1].includes('{{')) continue
        const solid = words.includes('bg-accent') && words.includes('text-accent-ink')
        const bordered = words.includes('hover:border-accent')
        if ((solid || bordered) && !words.some(word => ['cta-solid', 'cta-outline', 'card-hover'].includes(word)))
          bare.push(`${file}: ${match[1]}`)
      }
    }
    expect(bare).toEqual([])
  })

  test('the billing switch firms its rim when its label is hovered', () => {
    expect(readFileSync('config/css.ts', 'utf8')).toContain('.billing-input:not(:checked) ~ label:hover .billing-track { border-color: var(--accent) !important; }')
  })
})

describe('the homepage controls', () => {
  const home = () => flat(HOME_CSS)

  test('the call-to-action pills ease colour, depth and motion together', () => {
    const body = rule(HOME_CSS, '.cta-pill')
    for (const prop of ['color', 'background-color', 'border-color', 'box-shadow', 'translate', 'scale'])
      expect(body).toContain(`${prop} var(--t-interactive, 150ms ease-in-out)`)
  })

  test('the ghost pill gains a rim and a shadow, not just a fill', () => {
    expect(home()).toContain('.cta-pill--ghost:hover { border-color: color-mix(in srgb, currentColor 30%, transparent); box-shadow:')
  })

  test('the primary pill lifts, its disc nudges, and a press settles it', () => {
    const motion = motionBlocks(HOME_CSS)
    expect(motion).toContain('.cta-pill:hover { translate: 0 -1px; }')
    expect(motion).toContain('.cta-pill:active { translate: 0 0; scale: 0.985; }')
    expect(motion).toContain('.cta-pill:hover .cta-pill-disc { translate: 2px 0; }')
    expect(rule(HOME_CSS, '.cta-pill-disc')).toContain('transition: translate var(--t-interactive, 150ms ease-in-out)')
  })

  test('the glass pause button, the tab pills and the text link all answer', () => {
    expect(home()).toContain('.hero-pause-btn:hover { border-color: rgba(255, 255, 255, 0.46); }')
    expect(home()).toContain('.tab-pill { transition: color var(--t-interactive, 150ms ease-in-out)')
    expect(home()).toContain('.text-link:hover { text-decoration-color: currentColor; }')
    expect(motionBlocks(HOME_CSS)).toContain('.hero-pause-btn:active, .tab-pill:active { translate: 0 0; scale: 0.97; }')
  })
})

describe('the sweep through buddy serve, signed in', () => {
  const sheet = flat(preflights().join('\n'))
  const view = (path: string) => readFileSync(new URL(`../../resources/${path}`, import.meta.url), 'utf8')

  test('theme cards fill on hover, not only their border', () => {
    expect(sheet).toContain('.theme-card:hover { border-color: color-mix(in srgb, var(--accent) 45%, var(--border)); background: color-mix(in srgb, var(--text) 5%, transparent); }')
    expect(sheet).toContain('transition: border-color var(--t-interactive), background-color var(--t-interactive), transform var(--t-interactive);')
  })

  test('report rows fill on hover inside their card', () => {
    expect(view('views/reports/index.stx')).toContain('no-underline hover:bg-[color-mix(in_srgb,var(--text)_4%,transparent)] rounded-[inherit] [transition:background-color_150ms_ease-in-out]')
  })

  test('the secondary button sample shows the hover it documents', () => {
    expect(view('views/design-tokens.stx')).toContain('text-sm hover:bg-[color-mix(in_srgb,var(--text)_6%,transparent)] border border-line rounded-lg active:scale-[0.98] [transition:background-color_150ms_ease-in-out,transform_150ms_ease-in-out]')
  })
})
