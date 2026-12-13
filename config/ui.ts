import type { StxOptions } from '@stacksjs/stx'

/**
 * STX Configuration for Stacks
 * Note: Dashboard mode overrides these settings via serve() options
 */

export default {
  // Pin template topology to the application resources directory. This keeps
  // component, layout and partial resolution stable for CLI, dev and build
  // processes instead of asking each process to infer the same root.
  root: 'resources',

  // Where stx keeps everything it generates: the compiled-template cache, the
  // Crosswind CSS cache, client-script bundles, the route manifest and route
  // types. Stacks keeps every runtime-owned directory under storage/ rather
  // than a `.stx` in the project root - see `stxPath()` in @stacksjs/path,
  // which also exports this as STX_DIR for processes that never read a config.
  stateDir: 'storage/framework/stx',

  // Components, layouts and partials directories.
  //
  // These are resolved RELATIVE TO the explicit `resources` stx root.
  // Spelling them `resources/components` here made stx join the
  // root on a second time and look in `resources/resources/components`, so
  // `<Card />` in a template resolved to nothing and stx warned on every boot.
  pagesDir: 'views',
  componentsDir: 'components',

  // Expose @stacksjs/components' ui library (<Sidebar>, <Button>, ...)
  // to tag resolution everywhere — the dashboard's macOS-style sidebar
  // resolves through this. See the plugin file for the lookup order.
  plugins: ['./storage/framework/defaults/stx-components-plugin.ts'],

  layoutsDir: 'views/layouts',

  partialsDir: 'partials',

  /*
   * stx's client-script DOM guard: 25 rules at script-validation.js:1-127,
   * run by process.js on every non-server <script> body. serve.js forwards the
   * key only when it is literally present (`..."strict" in stxConfig`), so an
   * absent key means every violation is collected and then silently dropped,
   * which is how this app accumulated them unseen.
   *
   * Warning-first, matching bughq, loghq, statushq and analyticshq: the
   * warnings are the migration queue rather than a build break. Ratchet
   * failOnViolation to true once the queue is empty.
   *
   * allowPatterns stays EMPTY. The filter is a substring match on the rule's
   * message or pattern source and is rule-global with no way to scope it to one
   * call site, so a single entry can silently disable several rules at once.
   */
  strict: {
    enabled: true,
    // Hard-fail on a prohibited DOM call in a developer's own environment,
    // warn everywhere else. An ALLOWLIST deliberately, not `!== 'prod'`:
    // APP_ENV is typed 'local'|'dev'|'stage'|'prod' (config/env.ts) with no
    // 'production' member, and .env ships 'development', which is outside
    // that enum -- so any predicate written against 'production' is TRUE in
    // production, the exact inversion this guards against. An unset APP_ENV
    // falls through to warn-only for the same reason: a missing variable must
    // not be what turns a page into a 500. That covers the real production
    // path twice over: APP_ENV ships dotenvx-encrypted in .env.production, so
    // it arrives either decrypted as 'prod' or, if the key is missing, as the
    // literal 'encrypted:v2:...' string — and neither is in the list.
    //
    // A violation under this flag is a real HTTP 500 with the custom /500 page
    // (bun-plugin-stx serve.js:11111,11133), not a blank 200 -- verified
    // against the installed copy.
    failOnViolation: ['local', 'dev', 'development'].includes(process.env.APP_ENV ?? ''),
    allowPatterns: [],
  },

  // Whether this app serves the framework's default views, which include a
  // demo storefront (/cart, /checkout/*, /orders/:id) alongside the error
  // pages and mail previews. `true` serves all of them and is the historical
  // behaviour; `false` serves only `resources/views`; an array names the
  // subtrees to keep, e.g. `['errors', 'emails']`. Applies to `buddy dev` and
  // `buddy serve` alike, and to whatever the route manifest enumerates into
  // the sitemap.
  // Was `true`, which mounts every default view. That put a demo storefront on
  // reportshq.org: /cart answered 200 with "Your cart", /orders/1 with "Order
  // confirmed", and /dashboard with a scaffold this app does not use -- none of
  // them linked from anywhere, none in the sitemap, all indexable. errors and
  // emails are the two subtrees this app actually wants: real error pages, and
  // the mail previews. Everything else (auth, checkout, cms, dashboard, orders,
  // password, and the top-level cart/index/login/register scaffolds) is served
  // by this app's own resources/views or not wanted at all.
  defaultViews: ['errors'],

  app: {
    // --- Theme ---------------------------------------------------------------
    // The single declaration of how this app themes. Any useColorMode call in
    // the app MUST match these values: stx emits its pre-paint boot script from
    // this same option surface, and if the two disagree the boot script sets
    // one thing and hydration immediately undoes it, which is a worse flash
    // than having no boot script at all.
    //
    // Declaring it also stands down stx's legacy theme guard, which reads a
    // `theme` localStorage key nothing here writes and therefore falls through
    // to its own default - stamping the wrong theme on <html> before first
    // paint for anyone whose preference disagrees with it.
    colorMode: {
      storageKey: 'reportshq_theme',
      attribute: 'data-theme',
      darkClass: 'dark',
      initialMode: 'auto',
    },

    head: {
      title: 'ReportsHQ',
      lang: 'en',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'description', content: 'Reports that run inside your own Stacks or Laravel application, against your own database. Install a package, point it at the models you already have, and the numbers never leave your servers.' },
        // Both themes are declared so the browser paints its own chrome (form
        // controls, scrollbars) correctly before the generated sheet arrives.
        { name: 'color-scheme', content: 'light dark' },
        { name: 'theme-color', content: '#fcfbf9', media: '(prefers-color-scheme: light)' },
        { name: 'theme-color', content: '#0b0d12', media: '(prefers-color-scheme: dark)' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' },
        { rel: 'manifest', href: '/site.webmanifest' },
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        // Geist for text, Geist Mono for every figure. display=swap so a slow
        // font never blocks the first paint of a report.
        { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500;600&display=swap' },
      ],
    },
  },
} satisfies StxOptions & { defaultViews?: boolean | string[] }
