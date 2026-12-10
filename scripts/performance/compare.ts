import { appendFile, readFile } from 'node:fs/promises'

export interface Measurement { name: string, unit: string, samples: number[], medianMs: number, madMs: number }
export interface Report { version: number, bun: string, platform: string, arch: string, cpu: string, results: Measurement[] }
export function median(values: number[]): number {
  if (!values.length || values.some(n => !Number.isFinite(n) || n < 0)) throw new Error('Invalid measurement')
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}
export function compare(base: Report, head: Report): { failed: boolean, markdown: string } {
  for (const field of ['version', 'bun', 'platform', 'arch', 'cpu'] as const) {
    if (base[field] !== head[field]) throw new Error(`Incompatible benchmark ${field}`)
  }
  if (!base.results.length || base.results.length !== head.results.length) throw new Error('Missing benchmark cases')
  for (const report of [base, head]) {
    if (new Set(report.results.map(r => r.name)).size !== report.results.length) throw new Error('Duplicate benchmark cases')
    for (const row of report.results) {
      if (row.unit !== 'ms/operation' || row.samples.length < 5 || !Number.isFinite(row.medianMs) || row.medianMs <= 0 || !Number.isFinite(row.madMs) || row.madMs < 0) throw new Error('Invalid benchmark report')
      if (Math.abs(median(row.samples) - row.medianMs) > 1e-8 || Math.abs(median(row.samples.map(n => Math.abs(n - row.medianMs))) - row.madMs) > 1e-8) throw new Error('Invalid benchmark statistics')
    }
  }
  let failed = false
  const lines = ['| Workload | Base ms | Current ms | Change | Result |', '|---|---:|---:|---:|---|']
  for (const current of head.results) {
    const previous = base.results.find(r => r.name === current.name)
    if (!previous) throw new Error(`Missing baseline: ${current.name}`)
    const delta = current.medianMs - previous.medianMs
    // Fail only beyond BOTH a relative budget and the measured noise floor.
    const budget = Math.max(previous.medianMs * 0.30, 0.01, 3 * (previous.madMs + current.madMs))
    const regression = delta > budget
    failed = failed || regression
    lines.push(`| ${current.name} | ${previous.medianMs.toFixed(4)} | ${current.medianMs.toFixed(4)} | ${(100 * delta / previous.medianMs).toFixed(1)}% | ${regression ? 'REGRESSION' : 'pass'} |`)
  }
  return { failed, markdown: `${lines.join('\n')}\n` }
}
if (import.meta.main) {
  const base = JSON.parse(await readFile(process.argv[2]!, 'utf8'))
  const head = JSON.parse(await readFile(process.argv[3]!, 'utf8'))
  const result = compare(base, head)
  // eslint-disable-next-line no-console
  console.log(result.markdown)
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, result.markdown)
  if (result.failed) process.exitCode = 1
}
