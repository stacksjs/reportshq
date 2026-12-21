#!/usr/bin/env bun
/**
 * Build the compiled chart web components and distribute JS/CSS/builder assets
 * to `public/reportshq/`, `packages/stacks/resources/dist/`, and `packages/laravel/resources/`.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dir, '..')
const BUNDLE_DIR = resolve(ROOT, 'storage/framework/libs/packages/elements/dist')
const BUNDLE_JS = resolve(BUNDLE_DIR, 'bundle.js')
const BUNDLE_CSS = resolve(BUNDLE_DIR, 'bundle.css')
const CHARTS_CSS = resolve(ROOT, 'resources/components/charts/charts.css')
const GRID_CSS = resolve(ROOT, 'resources/components/charts/grid.css')
const CHARTS_INTERACT_JS = resolve(ROOT, 'resources/js/charts-interact.js')
const BUILDER_JS = resolve(ROOT, 'resources/js/reportshq-builder.js')

const EXPECTED_ELEMENTS = [
  'stacks-big-number',
  'stacks-line-chart',
  'stacks-bar-chart',
  'stacks-donut-chart',
  'stacks-heatmap-chart',
  'stacks-funnel-chart',
  'stacks-table-chart',
  'stacks-pivot-table',
  'stacks-combo-chart',
  'stacks-text-block',
] as const

function writeAtomic(target: string, data: string | Uint8Array): void {
  const temp = `${target}.tmp.${process.pid}`
  try {
    writeFileSync(temp, data)
    renameSync(temp, target)
  }
  catch (error) {
    try {
      if (existsSync(temp)) unlinkSync(temp)
    }
    catch {}
    throw error
  }
}

const proc = Bun.spawnSync([resolve(ROOT, 'buddy'), 'build', '--web-components'], {
  cwd: ROOT,
  stdout: 'inherit',
  stderr: 'inherit',
})

if (proc.exitCode !== 0) {
  console.error(`[build-charts] ./buddy build --web-components failed with exit code ${proc.exitCode}`)
  process.exit(proc.exitCode ?? 1)
}

for (const required of [BUNDLE_JS, BUNDLE_CSS, CHARTS_CSS, GRID_CSS, CHARTS_INTERACT_JS, BUILDER_JS]) {
  if (!existsSync(required)) {
    console.error(`[build-charts] Expected build input is missing: ${required}`)
    process.exit(1)
  }
}

const dirs = [
  'public/reportshq',
  'packages/stacks/resources/dist',
  'packages/laravel/resources/dist',
  'packages/laravel/resources/js',
]
for (const dir of dirs)
  mkdirSync(resolve(ROOT, dir), { recursive: true })

const combinedCss = [
  readFileSync(BUNDLE_CSS, 'utf8'),
  readFileSync(CHARTS_CSS, 'utf8'),
  readFileSync(GRID_CSS, 'utf8'),
].join('\n')

const rawBundleJs = readFileSync(BUNDLE_JS, 'utf8')
const interactJs = readFileSync(CHARTS_INTERACT_JS, 'utf8')
const jsText = `${rawBundleJs}\n${interactJs}`
const jsBytes = Buffer.from(jsText, 'utf8')
const builderBytes = readFileSync(BUILDER_JS)

if (jsBytes.byteLength === 0 || combinedCss.trim().length === 0 || builderBytes.byteLength === 0) {
  console.error('[build-charts] Refusing to distribute empty chart or builder artifacts.')
  process.exit(1)
}

const missingElements = EXPECTED_ELEMENTS.filter(tag => !jsText.includes(tag))
if (missingElements.length > 0) {
  console.error(`[build-charts] Compiled bundle is missing custom elements: ${missingElements.join(', ')}`)
  process.exit(1)
}

if (jsText.includes('stacks-wordmark') || /\bWordmark\b/.test(jsText)) {
  console.error('[build-charts] Compiled chart bundle leaked Wordmark into elements dist.')
  process.exit(1)
}

if (jsText.includes('i-hugeicons-')) {
  console.error('[build-charts] Compiled chart bundle contains unresolved i-hugeicons-* classes.')
  process.exit(1)
}

// Canonical public assets
writeAtomic(resolve(ROOT, 'public/reportshq/charts.css'), combinedCss)
writeAtomic(resolve(ROOT, 'public/reportshq/charts.js'), jsBytes)
writeAtomic(resolve(ROOT, 'public/reportshq/builder.js'), builderBytes)

// @reportshq/stacks package artifacts
writeAtomic(resolve(ROOT, 'packages/stacks/resources/dist/charts.css'), combinedCss)
writeAtomic(resolve(ROOT, 'packages/stacks/resources/dist/charts.js'), jsBytes)
writeAtomic(resolve(ROOT, 'packages/stacks/resources/dist/builder.js'), builderBytes)

// reportshq/laravel package artifacts
writeAtomic(resolve(ROOT, 'packages/laravel/resources/dist/reportshq-components.css'), combinedCss)
writeAtomic(resolve(ROOT, 'packages/laravel/resources/dist/reportshq.js'), jsBytes)
writeAtomic(resolve(ROOT, 'packages/laravel/resources/js/builder.js'), builderBytes)

console.log(`[build-charts] Built charts.js (${jsBytes.byteLength} B), charts.css (${combinedCss.length} B), and builder.js (${builderBytes.byteLength} B)`)
