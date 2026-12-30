/**
 * The marketing homepage's cinema-bento stylesheet.
 *
 * It follows the Rex-style playbook (stacks docs/guide/rex-style-marketing-
 * page.md) in ReportsHQ's palette: the cobalt of the app's accent as a
 * horizon split across the desktop and phone panes, Geist for type and Geist
 * Mono for every figure, and light and dark tokens that switch on exactly the
 * rules config/css.ts uses (light by default, dark for a dark system
 * preference unless `data-theme="light"`, and for an explicit
 * `data-theme="dark"`).
 *
 * Every rule is scoped to the page that holds `.home-bento`, which only
 * resources/views/index.stx renders, so the other marketing pages, the
 * account page and the report viewer are untouched.
 *
 * Nothing here needs JavaScript: the tabs and the workflow accordion are
 * radio state, Play/Pause is a checkbox, the FAQ is <details>, and the
 * floating header is a scroll timeline. Typed lines are highlighted on the
 * server (resources/data/highlight.ts) and revealed with clip-path plus steps().
 */
import { SYNTAX_DARK, SYNTAX_LIGHT, syntaxVariables } from '@stacksjs/components'
import { STEP_MS, timingClasses, typingDuration } from './home'

/** The page that renders the bento. */
export const HOME = 'html:has(.home-bento)'

/**
 * The tab and workflow ids. Each radio needs its own `:checked` selector, so
 * these must match resources/data/home.ts `explorerTabs` and `workflowSteps`;
 * tests/unit/marketing-rex-layout.test.ts holds them in step.
 */
export const HOME_TAB_IDS = ['stacks', 'laravel', 'report', 'refusals', 'exports'] as const
export const HOME_STEP_IDS = ['source', 'describe', 'blocks', 'refuse', 'read', 'export'] as const

const flat = (css: string): string => css.replace(/\n/g, ' ')

const LIGHT_TOKENS = `--bento-canvas: #e6e8ef;
  --bento-pane: #fbfbfd;
  --bento-pane-2: #f2f3f7;
  --bento-line: rgba(16, 17, 30, 0.08);
  --bento-ink: #101118;
  --bento-muted: rgba(16, 17, 30, 0.68);
  --bento-soft: rgba(16, 17, 30, 0.05);
  --bento-soft-hover: rgba(16, 17, 30, 0.09);
  --bento-dot: rgba(16, 17, 30, 0.14);
  --pill-bg: #3a4fd0;
  --pill-bg-hover: #3142b3;
  --pill-fg: #ffffff;
  --pill-disc: rgba(255, 255, 255, 0.18);
  --home-accent: #3a4fd0;
  ${flat(syntaxVariables(SYNTAX_LIGHT, ''))}`

const DARK_TOKENS = `--bento-canvas: #06070b;
  --bento-pane: #10121a;
  --bento-pane-2: #161925;
  --bento-line: rgba(236, 238, 255, 0.08);
  --bento-ink: #eef0fa;
  --bento-muted: rgba(236, 238, 255, 0.68);
  --bento-soft: rgba(236, 238, 255, 0.06);
  --bento-soft-hover: rgba(236, 238, 255, 0.11);
  --bento-dot: rgba(236, 238, 255, 0.12);
  --pill-bg: #eef1fb;
  --pill-bg-hover: #ffffff;
  --pill-fg: #111a4d;
  --pill-disc: rgba(17, 26, 77, 0.1);
  --home-accent: #8fa2ff;
  ${flat(syntaxVariables(SYNTAX_DARK, ''))}`

/**
 * One rule per timing class the scene data renders (resources/data/home.ts
 * `timingClasses`). Timing is a class rather than a style attribute because
 * the stx standards keep style="" out of templates (rule 11.5).
 */
function timingRules(): string {
  return timingClasses.map((name) => {
    const [kind, raw] = name.split('-') as [string, string]
    const n = Number(raw)
    if (kind === 'dl')
      return `  .${name} { --delay: ${n * STEP_MS}ms; }`
    if (kind === 'ch')
      return `  .${name} { --chars: ${n}; --dur: ${typingDuration(n)}ms; }`
    if (kind === 'in')
      return `  .${name} { --in: ${n * STEP_MS}ms; }`
    if (kind === 'out')
      return `  .${name} { --out: ${n * STEP_MS}ms; }`
    return `  .${name} { --to: ${n}%; }`
  }).join('\n')
}

/** One `:checked` rule per tab: show its panel and invert its pill. */
function tabSelectors(): string {
  return HOME_TAB_IDS.map(id => `  #it-${id}:checked ~ .tabs-ui .tab-panel[data-tab="${id}"] { display: grid; }
  #it-${id}:checked ~ .tabs-ui label[for="it-${id}"] { background: var(--bento-ink); color: var(--bento-pane); border-color: transparent; }
  #it-${id}:focus-visible ~ .tabs-ui label[for="it-${id}"] { outline: 2px solid var(--home-accent); outline-offset: 2px; }`).join('\n')
}

/** One `:checked` rule per workflow step: open its detail and show its output on the stage. */
function workflowSelectors(): string {
  return HOME_STEP_IDS.map(id => `  #wf-${id}:checked ~ .wf-grid .wf-item[data-step="${id}"] { background: var(--bento-soft); }
  #wf-${id}:checked ~ .wf-grid .wf-item[data-step="${id}"] .wf-label { color: var(--bento-ink); }
  #wf-${id}:checked ~ .wf-grid .wf-item[data-step="${id}"] .wf-detail { display: block; }
  #wf-${id}:checked ~ .wf-grid .wf-out[data-step="${id}"] { display: block; }
  #wf-${id}:focus-visible ~ .wf-grid .wf-item[data-step="${id}"] .wf-label { outline: 2px solid var(--home-accent); outline-offset: -2px; border-radius: 12px; }`).join('\n')
}

export const HOME_CSS = `
@keyframes home-term-type {
  from { clip-path: inset(0 100% 0 0); }
  to { clip-path: inset(0 0 0 0); }
}
/* Text never fades: a half-transparent line fails a contrast check that
   samples mid-animation. Lines type with clip-path, values wipe, the inbox
   card slides; colours stay solid. */
@keyframes home-term-line {
  from { transform: translateY(3px); }
  to { transform: none; }
}
@keyframes home-state-in {
  from { clip-path: inset(100% 0 0 0); }
  to { clip-path: inset(0 0 0 0); }
}
@keyframes home-state-out {
  from { clip-path: inset(0 0 0 0); }
  to { clip-path: inset(0 0 100% 0); }
}
@keyframes home-card-in {
  from { visibility: hidden; transform: translateY(14px) scale(0.97); }
  to { visibility: visible; transform: none; }
}
@keyframes home-bar {
  from { width: 0; }
  to { width: var(--to); }
}
/* A chart draws left to right: the whole line is there, uncovered. */
@keyframes home-wipe {
  from { clip-path: inset(0 100% 0 0); }
  to { clip-path: inset(0 0 0 0); }
}
@keyframes home-pulse {
  0% { box-shadow: 0 0 0 0 rgba(143, 162, 255, 0.55); }
  70%, 100% { box-shadow: 0 0 0 7px rgba(143, 162, 255, 0); }
}
@keyframes home-nav-reveal {
  from { transform: translateY(-105%); opacity: 0; pointer-events: none; }
  to { transform: none; opacity: 1; pointer-events: auto; }
}

${HOME} {
  --pane-gap: 6px;
  --pane-radius: 14px;
  --pane-inset: clamp(1.5rem, 4.2vw, 4rem);
  --row-h: clamp(660px, calc(100svh - 2 * var(--pane-gap)), 940px);
  --wide: var(--sans);
  --term-bg: #0b0b12;
  --term-line: rgba(236, 238, 255, 0.1);
  --term-text: #eceefa;
  --term-muted: rgba(225, 228, 250, 0.72);
  ${LIGHT_TOKENS}
}
@media (prefers-color-scheme: dark) {
  ${HOME}:not([data-theme="light"]) {
  ${DARK_TOKENS}
  }
}
${HOME}[data-theme="dark"] {
  ${DARK_TOKENS}
}

${HOME} {
  body, .home-shell { background: var(--bento-canvas); }
  /* The shared footer's smallest text is tuned for 4.5:1 on the site's own
     surface, not on the darker bento canvas, so it keeps a pane surface here. */
  .home-shell footer { background: var(--bento-pane); }
  .home-bento {
    width: 100%;
    max-width: 120rem;
    margin-inline: auto;
    padding: var(--pane-gap);
    display: flex;
    flex-direction: column;
    gap: var(--pane-gap);
    overflow-x: clip;
  }
  .bento-pane {
    position: relative;
    border-radius: var(--pane-radius);
    background: var(--bento-pane);
    border: 1px solid var(--bento-line);
    color: var(--bento-ink);
    overflow: clip;
  }
  .bento-pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--pane-gap);
  }
  .home-band { padding: clamp(2rem, 5vw, 4.5rem) var(--pane-inset); }
  .home-sr {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }

  /* Floating frosted header: hidden while the masthead owns the viewport,
     and slid in by the page's own scroll position once you are past it.
     Desktop only, so a phone keeps its menu at the top. Without scroll
     timelines the header stays at the top of the page as on every other
     page, and keyboard focus inside it always brings it back. */
  @media (min-width: 1024px) and (prefers-reduced-motion: no-preference) {
    @supports (animation-timeline: scroll()) {
      .site-nav {
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        z-index: 90;
        background: color-mix(in srgb, var(--bento-pane) 78%, transparent);
        backdrop-filter: blur(20px) saturate(1.4);
        -webkit-backdrop-filter: blur(20px) saturate(1.4);
        animation: home-nav-reveal linear both;
        animation-timeline: scroll(root block);
        animation-range: 55svh 80svh;
      }
      .site-nav:focus-within {
        animation: none;
        transform: none;
        opacity: 1;
        pointer-events: auto;
      }
    }
  }

  /* Code reads as typed: Geist Mono's contextual alternates
     would draw -> and => as arrows. On the descendants too, because a font
     shorthand on a line resets what its parent set. */
  .term-surface *, .hero-snippet, .hero-snippet *, .wf-command, .wf-command * {
    font-variant-ligatures: none;
    font-feature-settings: "calt" 0, "liga" 0;
  }

  /* Inline lead-in: a bright heading that runs on into a muted sentence. */
  .lead-group {
    max-width: 50rem;
    margin: 0;
    font-size: clamp(1.45rem, 2.3vw, 2.1rem);
    line-height: 1.18;
    letter-spacing: -0.03em;
  }
  .lead-group h2,
  .lead-group p {
    display: inline;
    margin: 0;
    font: inherit;
    font-family: var(--wide);
  }
  .lead-group h2 { color: var(--bento-ink); font-weight: 600; }
  .lead-group p { color: var(--bento-muted); font-weight: 450; }

  /* Pill buttons */
  .cta-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.55rem;
    height: 2.65rem;
    padding: 0 1.15rem;
    border-radius: 999px;
    font-size: 0.92rem;
    font-weight: 600;
    white-space: nowrap;
    text-decoration: none;
    transition: color var(--t-interactive, 150ms ease-in-out), background-color var(--t-interactive, 150ms ease-in-out), border-color var(--t-interactive, 150ms ease-in-out), box-shadow var(--t-interactive, 150ms ease-in-out), translate var(--t-interactive, 150ms ease-in-out), scale var(--t-interactive, 150ms ease-in-out);
  }
  .cta-pill:focus-visible { outline: 2px solid var(--home-accent); outline-offset: 3px; }
  /* On the wallpaper the accent ring sits on its own darker shade (1.4:1), so
     the pills there take the pause button's light ring instead. */
  .hero-backdrop .cta-pill:focus-visible { outline-color: #f1f2fb; }
  .cta-pill--primary { background: var(--pill-bg); color: var(--pill-fg); padding-right: 0.42rem; }
  .cta-pill--primary:hover { background: var(--pill-bg-hover); }
  .cta-pill-disc {
    display: inline-grid;
    place-items: center;
    width: 1.85rem;
    height: 1.85rem;
    border-radius: 999px;
    background: var(--pill-disc);
    transition: translate var(--t-interactive, 150ms ease-in-out), background-color var(--t-interactive, 150ms ease-in-out);
  }
  .cta-pill--ghost { background: var(--bento-soft); color: var(--bento-ink); border: 1px solid var(--bento-line); }
  .cta-pill--ghost:hover { background: var(--bento-soft-hover); }
  .cta-pill--on-wallpaper { height: 2.3rem; background: rgba(8, 9, 30, 0.34); color: #f1f2fb; border: 1px solid rgba(241, 242, 251, 0.28); font-size: 0.86rem; }
  .cta-pill--on-wallpaper:hover { background: rgba(8, 9, 30, 0.52); }

  /* Syntax tokens. Outside a terminal they follow the page theme; a
     terminal pins the dark set. */
  .tok-com { color: var(--stx-syntax-comment); font-style: italic; }
  .tok-str { color: var(--stx-syntax-string); }
  .tok-prop { color: var(--stx-syntax-attribute); }
  .tok-cmd { color: var(--stx-syntax-keyword); font-weight: 600; }
  .tok-fn { color: var(--stx-syntax-function); }
  .tok-flag { color: var(--stx-syntax-type); }
  .tok-num { color: var(--stx-syntax-numeric); }
  .tok-bool { color: var(--stx-syntax-constant); }
  .tok-prompt { color: var(--term-muted); }

  /* ── Band 1: the masthead ─────────────────────────────────────────── */
  .home-hero {
    position: relative;
    display: grid;
    grid-template-columns: minmax(310px, 380px) minmax(0, 2.35fr) minmax(260px, 0.92fr);
    gap: var(--pane-gap);
    min-height: var(--row-h);
  }
  .hero-pause-input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }
  .hero-pitch {
    display: flex;
    flex-direction: column;
    padding: clamp(1.5rem, 3vw, 2.25rem) clamp(1.25rem, 2vw, 1.75rem) clamp(2rem, 4vw, 3.5rem) clamp(1.5rem, 2.6vw, 2.5rem);
  }
  .hero-announcement {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.34rem 0.8rem;
    border-radius: 999px;
    background: var(--bento-soft);
    border: 1px solid var(--bento-line);
    color: var(--bento-muted);
    font-size: 0.8rem;
    font-weight: 550;
    text-decoration: none;
    transition: background-color var(--t-interactive), color var(--t-interactive);
  }
  .hero-announcement:hover { background: var(--bento-soft-hover); color: var(--bento-ink); }
  .hero-announcement:focus-visible { outline: 2px solid var(--home-accent); outline-offset: 3px; }
  .hero-pitch-main {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    margin-top: auto;
    padding-top: 2.5rem;
  }
  .hero-mark { display: block; border-radius: 16px; box-shadow: 0 12px 28px -10px rgba(58, 79, 208, 0.55); }
  .home-title {
    max-width: 11ch;
    margin: 1.4rem 0 0;
    text-wrap: balance;
    color: var(--bento-ink);
    font-family: var(--wide);
    font-size: clamp(1.9rem, 2.4vw, 2.5rem);
    font-weight: 600;
    line-height: 1.08;
    letter-spacing: -0.035em;
  }
  .hero-lead { margin: 0.9rem 0 0; max-width: 21rem; color: var(--bento-muted); font-size: 0.95rem; line-height: 1.55; }
  .hero-ctas { display: flex; flex-wrap: wrap; align-items: center; gap: 0.65rem; margin-top: 1.6rem; }
  .hero-snippet {
    margin: 1rem 0 0;
    display: block;
    max-width: 100%;
    padding: 0.5rem 0.7rem;
    border-radius: 10px;
    border: 1px solid var(--bento-line);
    background: var(--bento-pane-2);
    color: var(--bento-ink);
    font: 500 0.72rem/1.4 var(--mono);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .hero-snippet code { font: inherit; }
  .hero-platforms-wrap { margin-top: 1.6rem; }
  .hero-platforms-label { margin: 0 0 0.55rem; color: var(--bento-muted); font-size: 0.78rem; font-weight: 550; }
  .hero-platforms {
    display: flex;
    align-items: center;
    gap: 1.05rem;
    margin: 0;
    padding: 0;
    list-style: none;
    color: var(--bento-muted);
  }
  .hero-platforms li { display: inline-flex; font-size: 1.2rem; }

  /* One wallpaper, split across the desktop and phone panes so it reads as
     continuous across the 6px seam: the accent's cobalt into deep night. */
  .hero-backdrop {
    border: 0;
    color: #f1f3fb;
    background:
      radial-gradient(90% 80% at 82% 8%, rgba(143, 162, 255, 0.46), transparent 62%),
      radial-gradient(75% 70% at 12% 90%, rgba(35, 131, 180, 0.2), transparent 64%),
      linear-gradient(140deg, #5468f0 0%, #2a3aa8 46%, #0a0e26 100%);
    /* A solid base under the gradient: contrast checks read
       background-color and ignore images. */
    background-color: #2a3aa8;
  }
  .hero-desktop-card {
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: clamp(0.9rem, 1.5vw, 1.45rem);
    padding-top: clamp(3.4rem, 5vw, 4rem);
  }
  .hero-phone-card {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: clamp(1.25rem, 2vw, 2rem);
    background:
      radial-gradient(95% 75% at 15% 18%, rgba(143, 162, 255, 0.4), transparent 62%),
      radial-gradient(85% 75% at 88% 84%, rgba(35, 131, 180, 0.18), transparent 64%),
      linear-gradient(150deg, #4c5fe6 0%, #26339a 52%, #0a0e26 100%);
    background-color: #26339a;
  }

  /* Play/Pause, top-right of the desktop pane, drives both panes. */
  .hero-pause-btn {
    position: absolute;
    top: clamp(0.9rem, 1.5vw, 1.45rem);
    right: clamp(0.9rem, 1.5vw, 1.45rem);
    z-index: 2;
    display: inline-flex;
    align-items: center;
    height: 2rem;
    padding: 0 0.8rem;
    border-radius: 999px;
    background: rgba(8, 9, 30, 0.44);
    color: #f1f2fb;
    border: 1px solid rgba(241, 242, 251, 0.26);
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
  }
  .hero-pause-btn:hover { background: rgba(8, 9, 30, 0.62); }
  .hero-pause-btn span { display: inline-flex; align-items: center; gap: 0.4rem; }
  .hero-pause-btn .when-paused { display: none; }
  .hero-pause-input:checked ~ .hero-desktop-card .hero-pause-btn .when-playing { display: none; }
  .hero-pause-input:checked ~ .hero-desktop-card .hero-pause-btn .when-paused { display: inline-flex; }
  .hero-pause-input:focus-visible ~ .hero-desktop-card .hero-pause-btn { outline: 2px solid #f1f2fb; outline-offset: 2px; }
  .hero-pause-input:checked ~ .hero-backdrop * { animation-play-state: paused; }

  /* The desktop window */
  .term-surface {
    ${flat(syntaxVariables(SYNTAX_DARK, ''))}
    color: var(--term-text);
    background: var(--term-bg);
    border: 1px solid var(--term-line);
  }
  .hero-window {
    width: 100%;
    border-radius: 14px;
    box-shadow: 0 32px 70px -18px rgba(4, 4, 18, 0.7), 0 0 0 1px rgba(0, 0, 0, 0.3);
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .hero-window-bar {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.62rem 0.9rem;
    border-bottom: 1px solid var(--term-line);
    color: var(--term-muted);
    font-size: 0.76rem;
  }
  .hero-window-title { color: var(--term-text); font-weight: 600; }
  .hero-window-live { margin-left: auto; display: inline-flex; align-items: center; gap: 0.4rem; }
  .live-pulse {
    width: 7px;
    height: 7px;
    border-radius: 999px;
    background: #8fa2ff;
    box-shadow: 0 0 0 0 rgba(143, 162, 255, 0.55);
    animation: home-pulse 2s ease-out infinite;
  }
  .hero-window-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
    min-height: clamp(400px, 56svh, 600px);
  }
  .hero-pane { min-width: 0; padding: 0.95rem 1.05rem; }
  .hero-pane--term { display: flex; flex-direction: column; }
  .pane-stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.6rem;
    margin: auto 0 0;
    padding-top: 0.9rem;
    border-top: 1px solid var(--term-line);
  }
  .pane-stat { display: flex; flex-direction: column; gap: 0.15rem; min-width: 0; }
  .pane-stat-label { color: var(--term-muted); font: 600 0.66rem var(--sans); }
  .pane-stat-value { margin: 0; color: var(--term-text); font: 600 1.05rem/1.2 var(--mono); }
  .hero-pane-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
    color: var(--term-muted);
    font-size: 0.72rem;
    font-weight: 600;
  }
  .term-body { display: flex; flex-direction: column; gap: 0.18rem; font: 0.78rem/1.7 var(--mono); }
  .term-line { white-space: pre; }
  .term-line--com { color: var(--term-muted); }

  /* List rows: lead, target, result badge, tail. */
  .row {
    display: grid;
    grid-template-columns: 9.5ch minmax(0, 1fr) auto 6.5ch;
    gap: 0.6rem;
    align-items: center;
    white-space: nowrap;
  }
  .row-lead { color: var(--term-muted); font-weight: 600; }
  .row-target { overflow: hidden; text-overflow: ellipsis; }
  .row-tail { color: var(--term-muted); text-align: right; }
  .row-badge {
    padding: 0 0.45rem;
    border-radius: 6px;
    font-size: 0.68rem;
    font-weight: 650;
    line-height: 1.6;
  }
  .row-badge--ok { background: rgba(74, 222, 128, 0.15); color: #9cf0b8; }
  .row-badge--info { background: rgba(147, 197, 253, 0.16); color: #bcd8fd; }
  .row-badge--warn { background: rgba(251, 191, 36, 0.15); color: #fcd34d; }
  .row-badge--accent { background: rgba(143, 162, 255, 0.2); color: #c7d0ff; }
  .row-badge--muted { background: rgba(236, 238, 255, 0.1); color: var(--term-muted); }

  /* The report pane: five blocks, each answering once the description has
     what it needs, and one refusing in a sentence. */
  .hero-pane--report { display: flex; flex-direction: column; border-left: 1px solid var(--term-line); }
  .report-blocks { display: flex; flex-direction: column; gap: 0.5rem; }
  .kpi-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.5rem; }
  .block {
    min-width: 0;
    padding: 0.6rem 0.7rem;
    border-radius: 10px;
    background: rgba(236, 238, 255, 0.04);
    border: 1px solid var(--term-line);
  }
  .block-title { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; margin: 0; color: var(--term-muted); font: 600 0.68rem/1.4 var(--sans); }
  .block-value { display: grid; margin-top: 0.2rem; color: var(--term-text); font: 600 1.02rem/1.3 var(--mono); }
  .block-caption { color: var(--term-muted); font: 500 0.66rem/1.4 var(--sans); }
  .line-chart { display: block; width: 100%; height: 4.4rem; margin-top: 0.4rem; animation: home-wipe 1100ms cubic-bezier(0.4, 0, 0.2, 1) var(--in, 0ms) backwards; }
  .line-chart .line-draw { fill: none; stroke: #8fa2ff; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
  .line-chart .area-fill { fill: rgba(143, 162, 255, 0.14); }
  .bars { display: grid; gap: 0.3rem; margin-top: 0.45rem; animation: home-state-in 180ms ease var(--in, 0ms) backwards; }
  .bar-row { display: grid; grid-template-columns: 8ch minmax(0, 1fr) 5.5ch; gap: 0.5rem; align-items: center; color: var(--term-text); font: 0.7rem/1.5 var(--mono); }
  .bar-track { height: 7px; }
  .bar-fill { display: block; height: 100%; width: var(--to); border-radius: 3px; background: #8fa2ff; animation: home-bar 600ms cubic-bezier(0.16, 1, 0.3, 1) var(--in, 0ms) backwards; }
  .bar-value { color: var(--term-muted); text-align: right; }
  .block-badge { padding: 0 0.45rem; border-radius: 6px; font-size: 0.64rem; font-weight: 650; line-height: 1.6; }
  .block-badge--wait { background: rgba(236, 238, 255, 0.1); color: var(--term-muted); }
  .block-badge--refused { background: rgba(251, 191, 36, 0.15); color: #fcd34d; }
  .block-badge--ok { background: rgba(74, 222, 128, 0.15); color: #9cf0b8; }
  .block-message { margin: 0.35rem 0 0; color: var(--term-text); font: 0.7rem/1.5 var(--mono); animation: home-state-in 220ms ease var(--in, 0ms) backwards; }

  /* Typing: the full line is in the DOM from the first frame, so nothing
     shifts. clip-path slides over nested token spans without splitting them.
     The resting style is the finished line and the fill is backwards only:
     Chrome can end a steps() run one step short, and a forwards fill would
     freeze that last character clipped. */
  .typed {
    animation:
      home-term-line 240ms cubic-bezier(0.16, 1, 0.3, 1) var(--delay, 0ms) backwards,
      home-term-type var(--dur, 720ms) steps(var(--chars, 24), end) var(--delay, 0ms) backwards;
  }

  /* A value that changes over time: every state sits in one grid cell and
     wipes in at --in, and every state but the last wipes out at --out. */
  .state-stack { display: inline-grid; }
  .state-stack > .state {
    grid-area: 1 / 1;
    clip-path: inset(0 0 100% 0);
    animation: home-state-in 180ms ease var(--in, 0ms) both, home-state-out 180ms ease var(--out, 0ms) forwards;
  }
  .state-stack > .state--final { animation: home-state-in 180ms ease var(--in, 0ms) both; }

  /* The phone: the read-only report viewer in a phone browser, on the same clock. */
  .hero-phone {
    position: relative;
    width: min(100%, 288px);
    aspect-ratio: 9 / 19.2;
    max-height: calc(var(--row-h) - 4rem);
    padding: 10px;
    border-radius: 46px;
    background: #0b0b12;
    box-shadow: 0 30px 70px -20px rgba(4, 4, 18, 0.72), inset 0 0 0 1px rgba(255, 255, 255, 0.12);
  }
  .hero-phone-screen {
    position: relative;
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    padding: 2.5rem 0.95rem 1rem;
    border-radius: 36px;
    background: #f5f6fa;
    color: #101118;
    overflow: hidden;
  }
  .hero-phone-island {
    position: absolute;
    top: 0.62rem;
    left: 50%;
    width: 86px;
    height: 25px;
    border-radius: 999px;
    background: #0b0b12;
    transform: translateX(-50%);
  }
  .phone-url { margin: 0; color: rgba(16, 17, 30, 0.7); font-size: 0.66rem; text-align: center; }
  .phone-title { display: flex; align-items: center; justify-content: space-between; margin: 0; font: 600 0.95rem/1.2 var(--wide); letter-spacing: -0.02em; }
  .phone-sample { color: rgba(16, 17, 30, 0.7); font: 600 0.62rem var(--sans); letter-spacing: 0; }
  .phone-block { padding: 0.6rem 0.7rem; border-radius: 12px; background: #ffffff; border: 1px solid rgba(16, 17, 30, 0.08); }
  .phone-block-label { margin: 0; color: rgba(16, 17, 30, 0.7); font: 600 0.62rem var(--sans); }
  .phone-kpi-value { display: grid; margin-top: 0.15rem; color: #101118; font: 650 1.02rem/1.25 var(--mono); }
  .phone-kpi-value .state:not(.state--final) { color: rgba(16, 17, 30, 0.7); font: 600 0.7rem/1.6 var(--sans); }
  .phone-change { display: grid; min-height: 1.1em; color: rgba(16, 17, 30, 0.7); font: 600 0.6rem/1.5 var(--sans); }
  .phone-spark { display: block; width: 100%; height: 2rem; margin-top: 0.3rem; animation: home-wipe 1100ms cubic-bezier(0.4, 0, 0.2, 1) var(--in, 0ms) backwards; }
  .phone-spark path { fill: none; stroke: #3a4fd0; stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; }
  .hero-phone .bar-row { grid-template-columns: 7ch minmax(0, 1fr) 4.5ch; color: #101118; font-size: 0.6rem; }
  .hero-phone .bar-fill { background: #3a4fd0; }
  .hero-phone .bar-value { color: rgba(16, 17, 30, 0.7); }
  .phone-note {
    margin-top: auto;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    padding: 0.6rem 0.7rem;
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.96);
    border: 1px solid rgba(16, 17, 30, 0.1);
    box-shadow: 0 10px 24px -12px rgba(4, 4, 18, 0.4);
    animation: home-card-in 320ms cubic-bezier(0.16, 1, 0.3, 1) var(--in, 0ms) both;
  }
  .phone-note-from { display: flex; align-items: center; gap: 0.35rem; color: #92400e; font-size: 0.6rem; font-weight: 650; }
  .phone-note-line { color: #101118; font-size: 0.68rem; white-space: nowrap; }
  .phone-note-line + .phone-note-line { color: rgba(16, 17, 30, 0.76); }

  /* ── Bands below the masthead ─────────────────────────────────────── */
  .band-head { margin-bottom: clamp(1.5rem, 3vw, 2.5rem); }
  .term-card { border-radius: 14px; overflow: hidden; }
  /* A script keeps its lines: a narrow card scrolls sideways instead of
     wrapping. Each line is as wide as its text, so the typing clip-path
     reveals all of it. */
  .term-card .term-scroll { overflow-x: auto; }
  .term-card .term-scroll > .typed { white-space: pre; width: max-content; min-width: 100%; }
  .term-card .term-scroll:focus-visible { outline: 2px solid var(--home-accent); outline-offset: -2px; }
  .term-card-head {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.62rem 0.95rem;
    border-bottom: 1px solid var(--term-line);
    color: var(--term-muted);
    font-size: 0.74rem;
    font-weight: 600;
  }
  .term-card .term-body { padding: 1rem 1.05rem 1.2rem; min-height: 12.5rem; }
  .term-card .term-body > .code { white-space: pre; min-height: 1.7em; }

  /* The code explorer: five radios before the UI they drive. */
  .tab-input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
  .tab-list {
    display: flex;
    gap: 0.45rem;
    overflow-x: auto;
    scrollbar-width: none;
    padding: 0.2rem;
    margin: -0.2rem;
  }
  .tab-list::-webkit-scrollbar { display: none; }
  .tab-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    flex: none;
    height: 2.35rem;
    padding: 0 0.95rem;
    border-radius: 999px;
    border: 1px solid var(--bento-line);
    background: var(--bento-soft);
    color: var(--bento-muted);
    font-size: 0.86rem;
    font-weight: 600;
    cursor: pointer;
  }
  .tab-pill:hover { color: var(--bento-ink); background: var(--bento-soft-hover); }
  .tab-panel {
    display: none;
    grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
    gap: clamp(1.5rem, 3vw, 3rem);
    align-items: center;
    margin-top: 1.75rem;
  }
  .tab-copy h3 {
    margin: 0;
    font: 600 clamp(1.2rem, 1.6vw, 1.45rem)/1.2 var(--wide);
    letter-spacing: -0.02em;
    color: var(--bento-ink);
  }
  .tab-copy > p { margin: 0.75rem 0 0; color: var(--bento-muted); line-height: 1.6; max-width: 34rem; }
  .tab-points { margin: 1.2rem 0 0; padding: 0; list-style: none; display: grid; gap: 0.55rem; }
  .tab-points li { display: flex; align-items: center; gap: 0.55rem; color: var(--bento-ink); font-size: 0.93rem; }
  .tab-points i { color: var(--home-accent); flex: none; }
  .text-link {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    margin-top: 1.4rem;
    color: var(--home-accent);
    font-weight: 600;
    font-size: 0.92rem;
    text-decoration: none;
  }
  .tab-links { display: flex; flex-wrap: wrap; align-items: center; gap: 0 1.5rem; }
  .text-link:hover { text-decoration: underline; text-underline-offset: 4px; }
  .text-link:focus-visible { outline: 2px solid var(--home-accent); outline-offset: 3px; border-radius: 4px; }
${timingRules()}
${tabSelectors()}

  /* Where it runs: four quiet cards, each with its honest status. */
  .target-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--pane-gap);
  }
  .target {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    padding: 1.35rem 1.4rem 1.5rem;
    border-radius: 12px;
    border: 1px solid var(--bento-line);
    background: var(--bento-pane-2);
    color: inherit;
    text-decoration: none;
    transition: border-color var(--t-interactive);
  }
  .target:hover { border-color: color-mix(in srgb, var(--home-accent) 45%, var(--bento-line)); }
  .target:focus-visible { outline: 2px solid var(--home-accent); outline-offset: 3px; }
  .target-top { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; }
  .target-top i { font-size: 1.35rem; color: var(--home-accent); }
  .target-status { padding: 0.08rem 0.55rem; border-radius: 999px; background: var(--bento-soft); color: var(--bento-muted); font-size: 0.72rem; font-weight: 600; white-space: nowrap; }
  .target h3 { margin: 0.4rem 0 0; font: 600 1.05rem/1.25 var(--wide); color: var(--bento-ink); }
  .target p { margin: 0; color: var(--bento-muted); font-size: 0.92rem; line-height: 1.5; }

  /* The six-step workflow: radios drive the list and the stage together. */
  .wf-grid {
    display: grid;
    grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr);
    border-top: 1px solid var(--bento-line);
  }
  .wf-list { display: flex; flex-direction: column; gap: 0.25rem; padding: clamp(1.25rem, 3vw, 2.5rem) var(--pane-inset); }
  .wf-item { border-radius: 12px; }
  .wf-label {
    display: flex;
    align-items: center;
    gap: 0.85rem;
    padding: 0.85rem 0.95rem;
    cursor: pointer;
    color: var(--bento-muted);
    font-weight: 600;
  }
  .wf-num { font: 600 0.76rem var(--mono); color: var(--bento-muted); }
  .wf-title { font-size: 1rem; }
  .wf-detail { display: none; padding: 0 0.95rem 1rem 3.05rem; }
  .wf-detail p { margin: 0; color: var(--bento-muted); line-height: 1.55; font-size: 0.93rem; }
  .wf-command {
    display: block;
    margin-top: 0.75rem;
    padding: 0.5rem 0.75rem;
    border-radius: 10px;
    background: var(--bento-pane-2);
    border: 1px solid var(--bento-line);
    font: 0.76rem/1.5 var(--mono);
    color: var(--bento-ink);
    overflow-x: auto;
    white-space: nowrap;
  }
  .wf-command .tok-prompt { color: var(--bento-muted); }
  .wf-stage {
    display: grid;
    place-items: center;
    padding: clamp(1.25rem, 3vw, 2.5rem);
    background-color: var(--bento-pane-2);
    background-image: radial-gradient(circle, var(--bento-dot) 1px, transparent 1.2px);
    background-size: 18px 18px;
    border-left: 1px solid var(--bento-line);
  }
  .wf-out { display: none; width: min(100%, 34rem); }
  .wf-out .term-card .term-body { min-height: 9.5rem; }
${workflowSelectors()}

  /* Pillars: eight quiet cells, four across. */
  .pillar-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: clamp(1.75rem, 3vw, 2.75rem) clamp(1.25rem, 2.5vw, 2.5rem);
  }
  .pillar {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    color: inherit;
    text-decoration: none;
    border-radius: 10px;
  }
  .pillar:focus-visible { outline: 2px solid var(--home-accent); outline-offset: 6px; }
  .pillar i { font-size: 1.5rem; color: var(--home-accent); }
  .pillar h3 { margin: 0.35rem 0 0; font: 600 1.02rem/1.25 var(--wide); color: var(--bento-ink); }
  .pillar p { margin: 0; color: var(--bento-muted); font-size: 0.92rem; line-height: 1.5; }
  .pillar:hover h3 { color: var(--home-accent); }

  /* FAQ and the closing call to action */
  .faq-stack { display: flex; flex-direction: column; margin-top: 1.5rem; }
  .faq-stack details { border-top: 1px solid var(--bento-line); }
  .faq-stack details:last-child { border-bottom: 1px solid var(--bento-line); }
  .faq-stack summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 1rem 0;
    cursor: pointer;
    list-style: none;
    font-weight: 600;
    color: var(--bento-ink);
  }
  .faq-stack summary::-webkit-details-marker { display: none; }
  .faq-stack summary i { flex: none; color: var(--bento-muted); transition: transform var(--t-interactive); }
  .faq-stack details[open] summary i { transform: rotate(45deg); }
  .faq-stack summary:focus-visible { outline: 2px solid var(--home-accent); outline-offset: 2px; border-radius: 6px; }
  .faq-stack details p { margin: 0 0 1.1rem; color: var(--bento-muted); line-height: 1.6; max-width: 40rem; }
  .faq-more { margin: 1.25rem 0 0; color: var(--bento-muted); font-size: 0.93rem; }
  .faq-more a { color: var(--home-accent); font-weight: 600; text-underline-offset: 4px; }
  .cta-card {
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: 1.25rem;
    min-height: 22rem;
    padding: clamp(1.75rem, 4vw, 3.25rem);
  }
  .cta-card h2 { margin: 0; font: 600 clamp(1.7rem, 2.8vw, 2.5rem)/1.1 var(--wide); letter-spacing: -0.035em; color: #f6f7fd; }
  .cta-card p { margin: 0; color: rgba(246, 247, 253, 0.88); max-width: 28rem; line-height: 1.55; }
  .cta-card .hero-ctas { margin-top: 0.25rem; }
  .cta-card .cta-pill--primary { background: #f1f3fb; color: #111a4d; }
  .cta-card .cta-pill--primary .cta-pill-disc { background: rgba(17, 26, 77, 0.1); }
  .cta-compare { display: flex; flex-wrap: wrap; gap: 0.5rem; margin: 0; padding: 0; list-style: none; }
  .cta-compare-label { margin: 0.5rem 0 -0.5rem; color: rgba(246, 247, 253, 0.88); font-size: 0.82rem; font-weight: 600; }

  /* ── Responsive collapse ──────────────────────────────────────────── */
  /* The two bands full of typed lines skip rendering until they near the
     viewport, so they cost nothing on first paint. Only these two: a skipped
     subtree also freezes CSS transitions. */
  #how, #steps {
    content-visibility: auto;
    contain-intrinsic-size: auto 720px;
  }
  /* A link to a band lands below the floating header, not under it. */
  #how, #steps, #faq { scroll-margin-top: 5rem; }

  @media (max-width: 1180px) {
    .home-hero { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
    /* Stacked, the desktop and phone panes start below the first screen. */
    .hero-desktop-card, .hero-phone-card {
      content-visibility: auto;
      contain-intrinsic-size: auto 640px;
    }
    .hero-pitch { grid-column: 1 / -1; min-height: 0; }
    .hero-pitch-main { padding-top: 1.5rem; }
    .hero-desktop-card { grid-column: 1 / -1; }
    .hero-phone-card { grid-column: 1 / -1; }
    .pillar-grid, .target-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 896px) {
    .bento-pair, .wf-grid, .tab-panel { grid-template-columns: minmax(0, 1fr); }
    .hero-window-grid { grid-template-columns: minmax(0, 1fr); min-height: 0; }
    .hero-pane--report { border-left: 0; border-top: 1px solid var(--term-line); }
    .wf-stage { border-left: 0; border-top: 1px solid var(--bento-line); }
    .tab-panel { align-items: start; }
  }
  @media (max-width: 640px) {
    .home-bento { --pane-inset: 1.25rem; }
    .home-title { font-size: 2rem; }
    .term-body { font-size: 0.72rem; }
    .hero-pane--term .term-body { overflow-x: auto; }
    .row { grid-template-columns: 9.5ch minmax(0, 1fr) auto; gap: 0.45rem; }
    .row-tail { display: none; }
    .pillar-grid, .target-grid { grid-template-columns: minmax(0, 1fr); }
  }

  /* Reduced motion: the finished story, all at once, nothing moving. */
  @media (prefers-reduced-motion: reduce) {
    .typed {
      animation: none;
      transform: none;
      clip-path: none;
    }
    .state-stack > .state { animation: none; clip-path: inset(0 0 100% 0); }
    .state-stack > .state--final { clip-path: none; }
    .phone-note { animation: none; }
    .line-chart, .phone-spark, .bars, .bar-fill, .block-message { animation: none; clip-path: none; }
    .live-pulse { animation: none; }
    .hero-pause-btn { display: none; }
    .faq-stack summary i { transition: none; }
  }

  /* Rex interaction: how the homepage's controls answer a pointer. Last in the
     scope so it wins over the rules above at equal specificity. Colours stay
     where they are; this adds depth, press and motion. Movement only runs
     when reduced motion is not asked for. */
  .cta-pill--primary:hover { box-shadow: 0 10px 24px -12px rgba(0, 0, 0, 0.55); }
  .cta-pill--ghost:hover { border-color: color-mix(in srgb, currentColor 30%, transparent); box-shadow: 0 8px 20px -14px rgba(0, 0, 0, 0.55); }
  .cta-pill--on-wallpaper:hover { border-color: rgba(255, 255, 255, 0.5); }
  .cta-pill:active { box-shadow: 0 2px 6px -4px rgba(0, 0, 0, 0.5); }
  .hero-pause-btn { transition: background-color var(--t-interactive, 150ms ease-in-out), border-color var(--t-interactive, 150ms ease-in-out), translate var(--t-interactive, 150ms ease-in-out), scale var(--t-interactive, 150ms ease-in-out); }
  .hero-pause-btn:hover { border-color: rgba(255, 255, 255, 0.46); }
  .tab-pill { transition: color var(--t-interactive, 150ms ease-in-out), background-color var(--t-interactive, 150ms ease-in-out), border-color var(--t-interactive, 150ms ease-in-out), scale var(--t-interactive, 150ms ease-in-out); }
  .tab-pill:hover { border-color: color-mix(in srgb, currentColor 24%, transparent); }
  .text-link {
    text-decoration-line: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 4px;
    text-decoration-color: transparent;
    transition: color var(--t-interactive, 150ms ease-in-out), text-decoration-color var(--t-interactive, 150ms ease-in-out), opacity var(--t-interactive, 150ms ease-in-out);
  }
  .text-link:hover { text-decoration-color: currentColor; }
  @media (prefers-reduced-motion: no-preference) {
    .cta-pill:hover { translate: 0 -1px; }
    .cta-pill:active { translate: 0 0; scale: 0.985; }
    .cta-pill:hover .cta-pill-disc { translate: 2px 0; }
    .hero-pause-btn:hover { translate: 0 -1px; }
    .hero-pause-btn:active, .tab-pill:active { translate: 0 0; scale: 0.97; }
  }
  .wf-label, .wf-num { transition: color var(--t-interactive, 150ms ease-in-out); }
  .wf-label:hover { color: var(--bento-ink); }
  .wf-label:hover .wf-num { color: var(--home-accent); }
  .faq-stack summary { transition: color var(--t-interactive, 150ms ease-in-out); }
  .faq-stack summary:hover, .faq-stack summary:hover i { color: var(--home-accent); }
  .faq-stack summary i { transition: transform var(--t-interactive, 150ms ease-in-out), color var(--t-interactive, 150ms ease-in-out); }
  .faq-more a { text-decoration-line: underline; text-decoration-thickness: 1px; text-decoration-color: transparent; transition: text-decoration-color var(--t-interactive, 150ms ease-in-out); }
  .faq-more a:hover { text-decoration-color: currentColor; }
  .target { transition: border-color var(--t-interactive, 150ms ease-in-out), background-color var(--t-interactive, 150ms ease-in-out), box-shadow var(--t-interactive, 150ms ease-in-out), translate var(--t-interactive, 150ms ease-in-out); }
  .target:hover { background: var(--bento-soft); box-shadow: 0 10px 28px -18px rgba(0, 0, 0, 0.5); }
  @media (prefers-reduced-motion: no-preference) {
    .target:hover { translate: 0 -2px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .faq-stack summary i { transition: color var(--t-interactive, 150ms ease-in-out); }
    .target { transition: border-color var(--t-interactive, 150ms ease-in-out), background-color var(--t-interactive, 150ms ease-in-out), box-shadow var(--t-interactive, 150ms ease-in-out); }
  }
}
`
