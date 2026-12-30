/**
 * How every link and control eases between states: hover, press, focus.
 *
 * One preflight, registered in config/css.ts, shared by the marketing site, the
 * auth pages and the dashboard. Two rules shape it:
 *
 * 1. The baseline uses `:where()`, so it has zero specificity. Any rule that
 *    already names its own `transition`, focus ring or cursor keeps it; this
 *    only fills the gaps. A Crosswind `hover:` utility on a bare link used to
 *    snap; now the colour it sets eases over 150ms with no per-site class.
 *
 * 2. Movement (a lift, a press, an arrow nudge) lives under
 *    `prefers-reduced-motion: no-preference`. With reduced motion asked for,
 *    colours and fills still ease, because a fade is not motion, but nothing
 *    moves. The individual `translate` and `scale` properties are used instead
 *    of `transform`, so a nudge never replaces a transform an element already
 *    carries for its own layout.
 *
 * 3. The link helpers are Crosswind shortcuts, not rules here. Preflights all
 *    land in one cascade layer, and a marketing sheet's scoped
 *    \`html:has(...) a { text-decoration: none }\` outranks anything light
 *    enough to sit in a shared baseline. Utilities are unlayered, so they win
 *    without a specificity contest.
 *
 * The token sits on \`html\`, not \`:root\`, so no rule here reads as a palette
 * that could leak across layout groups.
 *
 * tests/unit/interaction-css.test.ts holds the contract and
 * scripts/validate-interactions.ts measures it in Chrome against the build.
 */

/** Everything a pointer or keyboard can act on. */
export const INTERACTIVE = 'a[href], button, summary, [role="button"], [role="tab"], input[type="submit"], input[type="button"], label[for]'

export const INTERACTION_CSS = `
html { --t-interactive: 150ms ease-in-out; }

:where(${INTERACTIVE}) {
  transition-property: color, background-color, border-color, opacity, box-shadow, text-decoration-color, transform, translate, scale, filter;
  transition-duration: 150ms;
  transition-timing-function: ease-in-out;
}

/* Trailing arrows lead the eye toward where the link goes. */
:where([class*="i-hugeicons-arrow-right"], [class*="i-hugeicons-arrow-up-right"], [class*="i-hugeicons-link-forward"]) {
  display: inline-block;
  transition: translate 150ms ease-in-out;
}

:where(${INTERACTIVE}, input, select, textarea):focus-visible {
  outline: 2px solid var(--focus-ring, var(--accent, currentColor));
  outline-offset: 2px;
}

:where(button, [role="button"], input[type="submit"], input[type="button"]):is(:disabled, [aria-disabled="true"]) { cursor: not-allowed; }
:where(button, a, [role="button"], input):is(:disabled, [aria-disabled="true"]):is(:hover, :active) {
  translate: none !important;
  scale: none !important;
  filter: none !important;
}

@media (prefers-reduced-motion: no-preference) {
  :where(a, button, [role="button"]):hover > :where([class*="i-hugeicons-arrow-right"], [class*="i-hugeicons-arrow-up-right"], [class*="i-hugeicons-link-forward"]):last-child { translate: 2px 0; }
}

@media (prefers-reduced-motion: reduce) {
  :where(${INTERACTIVE}) { transition-property: color, background-color, border-color, opacity, box-shadow, text-decoration-color; }
}
`

/**
 * Link flavours, registered as Crosswind shortcuts in config/css.ts.
 *
 *   link-underline  an underline at 40% that fills to the text colour
 *   link-quiet      no underline at rest; one eases in, and the text dims a touch
 *   link-fade       a logo or wordmark: a quiet dim, never a colour change
 */
export const INTERACTION_SHORTCUTS: Record<string, string> = {
  'link-underline': '[text-decoration-line:underline] [text-decoration-thickness:1px] [text-underline-offset:4px] '
    + '[text-decoration-color:color-mix(in_srgb,currentColor_40%,transparent)] hover:[text-decoration-color:currentColor]',
  'link-quiet': '[text-decoration-line:underline] [text-decoration-thickness:1px] [text-underline-offset:4px] '
    + '[text-decoration-color:transparent] hover:[text-decoration-color:currentColor] hover:[opacity:0.85]',
  'link-fade': 'hover:[opacity:0.85]',
}
