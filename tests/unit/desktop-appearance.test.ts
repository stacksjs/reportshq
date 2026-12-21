import { describe, expect, it } from 'bun:test'
import {
  defaultThemes,
  paletteFor,
  reportshqThemeVariables,
  selectedTheme,
  selectTheme,
  themeOptions,
} from '../../resources/functions/desktop-appearance'

describe('ReportsHQ Rex theme appearance', () => {
  it('exposes the full 41-theme Rex catalog with warm ReportsHQ defaults', () => {
    expect(defaultThemes).toEqual({ light: 'sunlit-parchment', dark: 'saffron-nightfall' })
    expect(themeOptions('light').length).toBe(14)
    expect(themeOptions('dark').length).toBe(27)
    expect(paletteFor('light').id).toBe('sunlit-parchment')
    expect(paletteFor('dark').id).toBe('saffron-nightfall')
  })

  it('produces ReportsHQ CSS variables for any Rex theme', () => {
    const lightVars = reportshqThemeVariables('light', 'sunlit-parchment')
    const darkVars = reportshqThemeVariables('dark', 'saffron-nightfall')
    expect(lightVars['--bg']).toContain('color(display-p3')
    expect(lightVars['--panel']).toContain('color(display-p3')
    expect(darkVars['--accent']).toContain('color(display-p3')
    expect(selectedTheme('light')).toBe('sunlit-parchment')
    expect(selectedTheme('dark')).toBe('saffron-nightfall')
    selectTheme('dark', 'ember-hollow')
    expect(paletteFor('dark', 'ember-hollow').id).toBe('ember-hollow')
  })
})
