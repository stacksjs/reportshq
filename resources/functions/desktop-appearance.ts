import type { DesktopScheme } from '@stacksjs/stx/native/desktop'
import { createDesktopAppearance } from '@stacksjs/stx/native/desktop'

export type Scheme = DesktopScheme

function readStorage(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined')
      return localStorage.getItem(key)
  }
  catch {}
  return null
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined')
      localStorage.setItem(key, value)
  }
  catch {}
}

const appearance = createDesktopAppearance({
  storagePrefix: 'reportshq',
  defaults: { light: 'sunlit-parchment', dark: 'saffron-nightfall' },
  readStorage,
  writeStorage,
})

export const defaultThemes = appearance.defaults
export const paletteFor = appearance.paletteFor
export const themeOptions = appearance.themeOptions
export const selectedTheme = appearance.selectedTheme
export const selectTheme = appearance.selectTheme
export const desktopTheme = appearance.desktopTheme
export const desktopThemeCss = appearance.cssVariables

export function reportshqThemeVariables(scheme: DesktopScheme, id?: string): Record<string, string> {
  const vars = appearance.cssVariables(scheme, id)
  return {
    ...vars,
    '--bg': vars['--stx-desktop-canvas'] ?? '',
    '--panel': vars['--stx-desktop-surface-raised'] ?? '',
    '--border': vars['--stx-desktop-stroke-subtle'] ?? '',
    '--text': vars['--stx-desktop-content'] ?? '',
    '--text-2': vars['--stx-desktop-content-secondary'] ?? '',
    '--text-3': vars['--stx-desktop-content-secondary'] ?? '',
    '--accent': vars['--stx-desktop-accent-solid'] ?? '',
  }
}

export function applyReportshqTheme(mode: DesktopScheme, id: string): { light: string, dark: string } {
  selectTheme(mode, id)
  const light = selectedTheme('light')
  const dark = selectedTheme('dark')
  if (typeof document !== 'undefined') {
    const prefersDark = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
    const activeScheme: DesktopScheme = prefersDark ? 'dark' : 'light'
    const vars = reportshqThemeVariables(activeScheme, activeScheme === 'dark' ? dark : light)
    const root = document.documentElement
    for (const [key, value] of Object.entries(vars))
      root.style.setProperty(key, value)
  }
  return { light, dark }
}
