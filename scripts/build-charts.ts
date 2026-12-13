#!/usr/bin/env bun
/**
 * Build the compiled chart web components and distribute JS/CSS/builder assets
 * to `public/reportshq/`, `packages/stacks/resources/dist/`, and `packages/laravel/resources/`.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dir, '..')
const BUNDLE_DIR = resolve(ROOT, 'storage/framework/libs/packages/elements/dist')
const BUNDLE_JS = resolve(BUNDLE_DIR, 'bundle.js')
const BUNDLE_CSS = resolve(BUNDLE_DIR, 'bundle.css')
const CHARTS_CSS = resolve(ROOT, 'resources/components/charts/charts.css')
const GRID_CSS = resolve(ROOT, 'resources/components/charts/grid.css')
const BUILDER_JS = resolve(ROOT, 'resources/js/reportshq-builder.js')

const proc = Bun.spawnSync([resolve(ROOT, 'buddy'), 'build', '--web-components'], {
  cwd: ROOT,
  stdout: 'inherit',
  stderr: 'inherit',
})

if (proc.exitCode !== 0) {
  console.error(`[build-charts] ./buddy build --web-components failed with exit code ${proc.exitCode}`)
  process.exit(proc.exitCode ?? 1)
}

for (const required of [BUNDLE_JS, BUNDLE_CSS, CHARTS_CSS, GRID_CSS, BUILDER_JS]) {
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

const jsBytes = readFileSync(BUNDLE_JS)
if (jsBytes.byteLength === 0 || combinedCss.trim().length === 0) {
  console.error('[build-charts] Refusing to distribute empty chart artifacts.')
  process.exit(1)
}

// Canonical public assets + root compatibility copies
writeFileSync(resolve(ROOT, 'public/reportshq/charts.css'), combinedCss)
writeFileSync(resolve(ROOT, 'public/reportshq-charts.css'), combinedCss)
copyFileSync(BUNDLE_JS, resolve(ROOT, 'public/reportshq/charts.js'))
copyFileSync(BUNDLE_JS, resolve(ROOT, 'public/reportshq-charts.js'))
copyFileSync(BUILDER_JS, resolve(ROOT, 'public/reportshq/builder.js'))

// @reportshq/stacks package artifacts
writeFileSync(resolve(ROOT, 'packages/stacks/resources/dist/charts.css'), combinedCss)
copyFileSync(BUNDLE_JS, resolve(ROOT, 'packages/stacks/resources/dist/charts.js'))
copyFileSync(BUILDER_JS, resolve(ROOT, 'packages/stacks/resources/dist/builder.js'))

// reportshq/laravel package artifacts
writeFileSync(resolve(ROOT, 'packages/laravel/resources/dist/reportshq-components.css'), combinedCss)
copyFileSync(BUNDLE_JS, resolve(ROOT, 'packages/laravel/resources/dist/reportshq.js'))
copyFileSync(BUILDER_JS, resolve(ROOT, 'packages/laravel/resources/js/builder.js'))

console.log(`[build-charts] Built charts.js (${jsBytes.byteLength} B) and charts.css (${combinedCss.length} B)`)
