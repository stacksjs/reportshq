import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { paletteFor, themeOptions } from '@stacksjs/stx/native/desktop'
import { defaultThemes } from '../../resources/functions/desktop-appearance'
import {
  isThemeId,
  resolveThemeIds,
  THEME_COOKIES,
  THEME_DEFAULTS,
  themeCards,
  themeCookie,
  themeCss,
  themeHead,
  themeStyleTag,
  themeSwatchStyleTag,
  themeTokens,
} from '../../app/Support/web-theme'

// The color tokens config/css.ts declares and the app chrome and charts read.
// A palette that leaves one out would let the house value show through under
// a Rex theme.
const TOKENS = [
  'color-scheme',
  '--bg',
  '--panel',
  '--border',
  '--text',
  '--text-2',
  '--text-3',
  '--accent',
  '--accent-soft',
  '--accent-ink',
  '--pos',
  '--neg',
  '--warn',
  '--series-1',
  '--series-2',
  '--series-3',
  '--series-4',
  '--series-5',
  '--series-other',
  '--grid',
  '--axis',
]

const ROOT = join(import.meta.dir, '../..')
const APP_PAGES = ['account.stx', 'reports/index.stx', 'reports/[slug].stx', 'cli/connect.stx']

describe('web Rex theme catalog (#69)', () => {
  it('opens on the pair resources/functions/desktop-appearance.ts declares', () => {
    expect(THEME_DEFAULTS).toEqual({ light: defaultThemes.light, dark: defaultThemes.dark })
    expect(THEME_DEFAULTS).toEqual({ light: 'sunlit-parchment', dark: 'saffron-nightfall' })
  })

  it('covers every color token config/css.ts declares', () => {
    const css = readFileSync(join(ROOT, 'config/css.ts'), 'utf8')
    const tokens = css.slice(css.indexOf('const TOKENS'), css.indexOf('const PAGE_CSS'))
    const declared = new Set([...tokens.matchAll(/^\s*(--[a-z0-9-]+):/gm)].map(m => m[1]))
    declared.delete('--sans')
    declared.delete('--mono')
    expect([...declared].sort()).toEqual(TOKENS.filter(t => t.startsWith('--')).sort())
  })

  it('offers the whole catalog: 14 light and 27 dark', () => {
    expect(themeCards('light', THEME_DEFAULTS.light)).toHaveLength(14)
    expect(themeCards('dark', THEME_DEFAULTS.dark)).toHaveLength(27)
  })

  it('maps every theme onto every token, with no empty values', () => {
    for (const scheme of ['light', 'dark'] as const) {
      for (const { value } of themeOptions(scheme)) {
        const tokens = themeTokens(paletteFor(scheme, value, THEME_DEFAULTS))
        expect(Object.keys(tokens).sort()).toEqual([...TOKENS].sort())
        for (const v of Object.values(tokens))
          expect(v.trim().length).toBeGreaterThan(0)
        expect(tokens['color-scheme']).toBe(scheme)
      }
    }
  })

  it('falls back to the defaults for missing or tampered cookies', () => {
    expect(resolveThemeIds(undefined)).toEqual(THEME_DEFAULTS)
    expect(resolveThemeIds({})).toEqual(THEME_DEFAULTS)
    expect(resolveThemeIds({
      [THEME_COOKIES.light]: '</style><script>',
      [THEME_COOKIES.dark]: 'sunlit-parchment', // a light id in the dark slot
    })).toEqual(THEME_DEFAULTS)
  })

  it('honours a valid choice per scheme', () => {
    expect(resolveThemeIds({ [THEME_COOKIES.light]: 'buttercream-diner', [THEME_COOKIES.dark]: 'abyssal-trench' }))
      .toEqual({ light: 'buttercream-diner', dark: 'abyssal-trench' })
  })

  it('only accepts catalog ids for the right scheme', () => {
    expect(isThemeId('light', 'sunlit-parchment')).toBe(true)
    expect(isThemeId('dark', 'sunlit-parchment')).toBe(false)
    expect(isThemeId('dark', 'saffron-nightfall')).toBe(true)
    expect(isThemeId('dark', undefined)).toBe(false)
  })

  it('writes the overrides under the same four selectors as config/css.ts', () => {
    const css = themeCss(THEME_DEFAULTS)
    expect(css).toContain(':root { color-scheme: light;')
    expect(css).toContain('@media (prefers-color-scheme: dark) { :root { color-scheme: dark;')
    expect(css).toContain(':root[data-theme=\'dark\'] { color-scheme: dark;')
    expect(css).toContain(':root[data-theme=\'light\'] { color-scheme: light;')
    // Nothing a cookie controls reaches the stylesheet unvalidated.
    expect(themeStyleTag({ [THEME_COOKIES.light]: '</style><script>alert(1)</script>' })).not.toContain('<script>')
  })

  it('claims the head metas stx would otherwise print first', () => {
    const { meta } = themeHead({ [THEME_COOKIES.dark]: 'abyssal-trench' })
    expect(meta.every(m => m['data-stx-theme-meta'] === '1')).toBe(true)
    expect(meta[0]).toMatchObject({ name: 'color-scheme' })
    expect(meta.slice(1).map(m => m.media)).toEqual(['(prefers-color-scheme: light)', '(prefers-color-scheme: dark)'])
    expect(meta[2].content).toBe(paletteFor('dark', 'abyssal-trench').backgroundHex)
  })

  it('marks the current choice and the default card', () => {
    const cards = themeCards('dark', 'abyssal-trench')
    expect(cards[0]).toMatchObject({ id: THEME_DEFAULTS.dark, isDefault: true, isOn: false, cls: 'theme-card', pressed: 'false' })
    expect(cards.filter(c => c.isOn).map(c => c.id)).toEqual(['abyssal-trench'])
    expect(cards.find(c => c.isOn)).toMatchObject({ cls: 'theme-card is-on', pressed: 'true' })
  })

  it('colors every swatch from one stylesheet, with no inline style attribute', () => {
    const tag = themeSwatchStyleTag()
    for (const scheme of ['light', 'dark'] as const) {
      for (const { value } of themeOptions(scheme))
        expect(tag).toContain(`.theme-card[data-swatch='${value}'] { --sw-bg: `)
    }
    const account = readFileSync(join(ROOT, 'resources/views/account.stx'), 'utf8')
    expect(account).toContain('{!! swatchStyle !!}')
    expect(account).not.toContain('style="{{ c.style }}"')
  })

  it('stores the choice for a year, secure only over https', () => {
    expect(themeCookie('dark', 'abyssal-trench', false))
      .toBe('reportshq_theme_dark=abyssal-trench; path=/; max-age=31536000; samesite=lax')
    expect(themeCookie('light', 'buttercream-diner', true)).toEndWith('; samesite=lax; secure')
  })

  it('themes every signed-in page, with its useHead first', () => {
    for (const page of APP_PAGES) {
      const src = readFileSync(join(ROOT, 'resources/views', page), 'utf8')
      expect(src).toContain('{!! themeStyle !!}')
      const first = src.search(/\b(useHead|useSeoMeta)\(/)
      expect(src.slice(first)).toStartWith('useHead(themeHead(')
    }
  })

  it('leaves the marketing pages on the house colors', () => {
    for (const page of ['index.stx', 'pricing.stx', 'login.stx', 'register.stx'])
      expect(readFileSync(join(ROOT, 'resources/views', page), 'utf8')).not.toContain('themeStyle')
  })
})

describe('colour mode choice on the account page (#65)', () => {
  const account = readFileSync(join(ROOT, 'resources/views/account.stx'), 'utf8')

  it('offers Light, Dark and System as one labelled group of toggle buttons', () => {
    expect(account).toMatch(/role="group"\s+aria-label="Colour mode"\s+data-appearance-mode/)
    expect(account).toContain(`{ value: 'light', label: 'Light', icon: 'i-hugeicons-sun-03' }`)
    expect(account).toContain(`{ value: 'dark', label: 'Dark', icon: 'i-hugeicons-moon-02' }`)
    expect(account).toContain(`{ value: 'auto', label: 'System', icon: 'i-hugeicons-computer' }`)
    expect(account).toContain(`:aria-pressed="appearance === choice.value ? 'true' : 'false'"`)
    expect(account).toContain('@click="chooseAppearance(choice.value)"')
  })

  it('writes the store the top bar reads, and follows changes made elsewhere', () => {
    expect(account).toContain('const colorMode = useColorMode()')
    expect(account).toContain('state<\'light\' | \'dark\' | \'auto\'>(colorMode.preference)')
    expect(account).toMatch(/function chooseAppearance\([^)]*\): void \{\s*colorMode\.set\(value\)/)
    expect(account).toContain('colorMode.subscribe(')
  })

  it('styles the chosen mode from aria-pressed and eases every change', async () => {
    const { loadCssEngine } = await import('../../node_modules/@stacksjs/stx/dist/dev-server/ts-css.js')
    const { mergeCssConfig } = await import('../../node_modules/@stacksjs/stx/dist/ts-css-config.js')
    const theme = (await import('../../config/css')).default
    const engine = await loadCssEngine()
    if (!engine)
      throw new Error('The installed STX CSS engine is required')
    const generator = new engine.CSSGenerator(mergeCssConfig(engine.defaultConfig || engine.config, theme).config)
    generator.generate('mode-pill')
    const css = generator.toCSS(false, false)
    expect(css).toContain('[aria-pressed="true"]')
    expect(css).toMatch(/\[aria-pressed="true"\][^{]*\{[^}]*background-color: var\(--accent\)/)
    expect(css).toContain(':not(:disabled):hover')
    expect(css).toContain('prefers-reduced-motion: no-preference')
  })
})
