import type { DesktopScheme, DesktopThemeSwatch, RexDesktopPalette } from '@stacksjs/stx/native/desktop'
import { paletteFor, themeOptions, themeSwatches } from '@stacksjs/stx/native/desktop'

/**
 * The Rex theme catalog on the web app (stacksjs/reportshq#69).
 *
 * stx ships the 41 Rex palettes (14 light, 27 dark). Every HQ app offers the
 * same catalog and differs only in its default. reportshq's pair is the one
 * resources/functions/desktop-appearance.ts declares, and a unit test keeps the
 * two from drifting.
 *
 * The choice lives in two cookies, one per scheme, so the server themes the
 * very first paint. An app page prints `themeStyleTag(cookies)`, and the top
 * bar's sun/moon toggle still decides which of the two is showing, because the
 * overrides are written under the same four selectors config/css.ts uses.
 * Marketing pages never print the tag, so they keep the house colors.
 */
export const THEME_DEFAULTS = { light: 'sunlit-parchment', dark: 'saffron-nightfall' } as const

export const THEME_COOKIES: Record<DesktopScheme, string> = {
  light: 'reportshq_theme_light',
  dark: 'reportshq_theme_dark',
}

/** One year, in seconds. The choice is a preference, not a session. */
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

const KNOWN: Record<DesktopScheme, Set<string>> = {
  light: new Set(themeOptions('light').map(o => o.value)),
  dark: new Set(themeOptions('dark').map(o => o.value)),
}

/** True when `id` is a catalog theme for `scheme`. */
export function isThemeId(scheme: DesktopScheme, id: unknown): id is string {
  return typeof id === 'string' && KNOWN[scheme].has(id)
}

/** The theme ids to render, from a cookie map. Anything unknown is the default. */
export function resolveThemeIds(cookies: Record<string, string | undefined> | null | undefined): Record<DesktopScheme, string> {
  const light = cookies?.[THEME_COOKIES.light]
  const dark = cookies?.[THEME_COOKIES.dark]
  return {
    light: isThemeId('light', light) ? light : THEME_DEFAULTS.light,
    dark: isThemeId('dark', dark) ? dark : THEME_DEFAULTS.dark,
  }
}

/** An ANSI hue from the palette, or the accent when a palette has fewer. */
function hue(p: RexDesktopPalette, index: number): string {
  return p.ansi[index] ?? p.accentSolid
}

/**
 * A palette mapped onto reportshq's tokens: the chrome colors, the three
 * status colors and the chart colors. config/css.ts routes every utility
 * (`bg-canvas`, `bg-panel`, `border-line`, `text-muted` ...) and every chart
 * through these.
 */
export function themeTokens(p: RexDesktopPalette): Record<string, string> {
  return {
    'color-scheme': p.appearance,
    '--bg': p.terminalBackground,
    '--panel': p.surfaceRaised,
    '--border': p.strokeSubtle,
    '--text': p.content,
    '--text-2': p.contentSecondary,
    // Rex has two text levels; the third sits a step closer to the background.
    '--text-3': `color-mix(in oklab, ${p.contentSecondary} 80%, ${p.terminalBackground})`,
    '--accent': p.accentSolid,
    '--accent-soft': p.accentContainer,
    '--accent-ink': p.accentOnSolid,
    '--pos': p.success,
    '--neg': p.danger,
    '--warn': p.warning,
    // Chart series in the order the house palette had them: indigo, pink,
    // amber, green, cyan. Each Rex theme tunes its ANSI hues to read on its own
    // background, which is what a series needs.
    '--series-1': hue(p, 4),
    '--series-2': hue(p, 5),
    '--series-3': hue(p, 3),
    '--series-4': hue(p, 2),
    '--series-5': hue(p, 6),
    '--series-other': p.contentSecondary,
    '--grid': `color-mix(in srgb, ${p.content} 9%, transparent)`,
    '--axis': `color-mix(in srgb, ${p.content} 32%, transparent)`,
  }
}

function block(selector: string, tokens: Record<string, string>): string {
  const body = Object.entries(tokens).map(([k, v]) => `${k}: ${v};`).join(' ')
  return `${selector} { ${body} }`
}

/**
 * The stylesheet for one light/dark pair, written under the same four
 * selectors as config/css.ts TOKENS. It is unlayered and comes after the
 * base tokens, so it wins without a specificity fight.
 */
export function themeCss(ids: Record<DesktopScheme, string>): string {
  const light = themeTokens(paletteFor('light', ids.light, THEME_DEFAULTS))
  const dark = themeTokens(paletteFor('dark', ids.dark, THEME_DEFAULTS))
  return [
    block(':root', light),
    `@media (prefers-color-scheme: dark) { ${block(':root', dark)} }`,
    block(':root[data-theme=\'dark\']', dark),
    block(':root[data-theme=\'light\']', light),
  ].join('\n')
}

export interface ThemeHead {
  meta: { 'name': string, 'content': string, 'media'?: string, 'data-stx-theme-meta': '1' }[]
}

/**
 * The `useHead()` part: `color-scheme` and a `theme-color` per scheme, so a
 * phone's browser bar matches the theme.
 *
 * stx prints its own white and black theme-color metas first unless a meta
 * already carries `data-stx-theme-meta`, and the first match wins, so these
 * carry it. Call this before any other useHead or useSeoMeta on the page: a
 * later head merge drops the second theme-color (stacksjs/stx#2364).
 *
 * The token overrides do NOT go through useHead, whose `style` entries never
 * reach the page. A page prints `themeStyleTag()` raw instead.
 */
export function themeHead(cookies: Record<string, string | undefined> | null | undefined): ThemeHead {
  const ids = resolveThemeIds(cookies)
  return {
    meta: [
      { 'name': 'color-scheme', 'content': 'light dark', 'data-stx-theme-meta': '1' },
      { 'name': 'theme-color', 'content': paletteFor('light', ids.light, THEME_DEFAULTS).backgroundHex, 'media': '(prefers-color-scheme: light)', 'data-stx-theme-meta': '1' },
      { 'name': 'theme-color', 'content': paletteFor('dark', ids.dark, THEME_DEFAULTS).backgroundHex, 'media': '(prefers-color-scheme: dark)', 'data-stx-theme-meta': '1' },
    ],
  }
}

/** The token overrides as a <style> tag, for a page to print with {!! !!}. */
export function themeStyleTag(cookies: Record<string, string | undefined> | null | undefined): string {
  return `<style data-reportshq-theme>${themeCss(resolveThemeIds(cookies))}</style>`
}

export interface ThemeCard {
  id: string
  name: string
  scheme: DesktopScheme
  isDefault: boolean
  isOn: boolean
  /** Precomputed for the template, which should not branch inside attributes. */
  cls: string
  pressed: 'true' | 'false'
  /** The swatch's custom properties: background, ink, accent, three ANSI hues. */
  style: string
}

/** The picker's cards for one scheme, the default first. */
export function themeCards(scheme: DesktopScheme, selected: string): ThemeCard[] {
  return themeSwatches(scheme, THEME_DEFAULTS).map((s: DesktopThemeSwatch) => ({
    id: s.id,
    name: s.name,
    scheme,
    isDefault: s.isDefault,
    isOn: s.id === selected,
    cls: s.id === selected ? 'theme-card is-on' : 'theme-card',
    pressed: s.id === selected ? 'true' : 'false',
    style: `--sw-bg: ${s.backgroundHex}; --sw-ink: ${s.foregroundHex}; --sw-accent: ${s.accentSolid}; --sw-a: ${s.ansi[1] ?? s.accentSolid}; --sw-b: ${s.ansi[2] ?? s.accentSolid}; --sw-c: ${s.ansi[4] ?? s.accentSolid};`,
  }))
}

/**
 * The picker's swatch colors as one stylesheet, a rule per catalog theme keyed
 * by the card's `data-swatch`. Inline `style=""` attributes are what the stx
 * standards forbid (rule 11.5), and the ids are catalog slugs, so nothing a
 * visitor sends reaches this CSS.
 */
export function themeSwatchStyleTag(): string {
  const rules = (['light', 'dark'] as const)
    .flatMap(scheme => themeCards(scheme, ''))
    .map(c => `.theme-card[data-swatch='${c.id}'] { ${c.style} }`)
  return `<style data-reportshq-swatches>${rules.join('\n')}</style>`
}

/** The Set-Cookie value that stores `id` for `scheme`. */
export function themeCookie(scheme: DesktopScheme, id: string, secure: boolean): string {
  return `${THEME_COOKIES[scheme]}=${encodeURIComponent(id)}; path=/; max-age=${THEME_COOKIE_MAX_AGE}; samesite=lax${secure ? '; secure' : ''}`
}
