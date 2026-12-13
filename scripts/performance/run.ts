import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { cpus, platform, arch } from 'node:os'
import { workloads } from './workloads'
import { median } from './compare'

export interface Workload { name: string, run: () => unknown | Promise<unknown>, verify: () => void | Promise<void>, teardown?: () => void | Promise<void> }
const root = resolve(process.env.BENCH_ROOT || process.cwd())
const cases: Workload[] = await workloads(root)
if (!cases.length || new Set(cases.map(c => c.name)).size !== cases.length) throw new Error('Benchmarks must have unique, nonempty cases')
const results = []
try {
  for (const item of cases) {
    await item.verify()
    // Warm module caches and JIT paths without including setup in measurements.
    const warmup = performance.now()
    while (performance.now() - warmup < 200) await item.run()
    const samples = []
    for (let sample = 0; sample < 9; sample++) {
      const start = performance.now()
      let iterations = 0
      do {
        await item.run()
        iterations++
      } while (performance.now() - start < 150)
      samples.push((performance.now() - start) / iterations)
    }
    const medianMs = median(samples)
    results.push({ name: item.name, unit: 'ms/operation', samples, medianMs, madMs: median(samples.map(n => Math.abs(n - medianMs))) })
    // eslint-disable-next-line no-console
    console.log(`${item.name}: ${medianMs.toFixed(4)} ms/operation`)
  }
}
finally {
  for (const item of cases)
    await item.teardown?.()
}
const output = resolve(process.argv[2] || 'storage/benchmarks/current.json')
await mkdir(dirname(output), { recursive: true })
const revision = Bun.spawnSync(['git', '-C', root, 'rev-parse', 'HEAD']).stdout.toString().trim()
await writeFile(output, `${JSON.stringify({ version: 1, revision, bun: Bun.version, platform: platform(), arch: arch(), cpu: cpus()[0]?.model, results }, null, 2)}\n`)
