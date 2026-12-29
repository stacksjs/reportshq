import type { LintConfig } from '@stacksjs/types'

/**
 * Lint configuration.
 *
 * Code style lives in `config/code-style.ts` (pickier's own options). This file
 * holds the checks Stacks runs on top of it - today, the stx conformance
 * checks behind `buddy lint --stx`.
 *
 * The baselines are a ratchet. A number is a DEBT, not a target: going above
 * one fails, and dropping below one is reported too, so a cleared violation has
 * to be recorded rather than quietly banked. Every non-zero entry names what
 * clears it.
 */
const config: LintConfig = {
  stx: {
    // An HTML email has no stylesheet that reaches it, so its templates and the
    // layout they render through (resources/components/Email) inline styles.
    styleExempt: ['resources/emails/', 'resources/components/Email/'],
    // The email layout writes the whole email document, DOCTYPE included.
    doctypeExempt: ['resources/components/Email/EmailLayout.stx'],
    baselines: {
      // Held at zero - each of these breaks a page or silently drops content.
      'comment-landmine': 0,
      'dist-component-error': 0,
      'dist-layout-published': 0,
      'dist-path-leak': 0,
      'plain-internal-anchor': 0,
      'script-tag-balance': 0,
      'strict-lint': 0,
      'stx-config-keys': 0,
      'unmanaged-timer': 0,

      // coming-soon.stx is a standalone shell that still owns its DOCTYPE.
      'doctype-no-nolayout': 1,

      // Four custom-element chart components (whose `<style>` blocks are
      // extracted into `@reportshq/elements` by scripts/build-charts.ts) plus
      // coming-soon.stx.
      'style-block': 5,

      // Pre-paint theme read in AppNav.stx, full-page auth redirects in
      // login/register/forgot, and imperative coming-soon.stx.
      'dom-guard': 9,

      // Dynamic data-bound SVG/layout widths and positions on chart/report views.
      'inline-style-attr': 19,
    },
  },
}

export default config
