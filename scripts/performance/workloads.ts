import assert from 'node:assert/strict'
import type { Workload } from './run'

export async function workloads(root: string): Promise<Workload[]> {
  const { Database } = await import('bun:sqlite')
  const { Registry } = await import(`${root}/packages/stacks/src/semantic.ts`)
  const { Compiler } = await import(`${root}/packages/stacks/src/compiler.ts`)
  const { Runner } = await import(`${root}/packages/stacks/src/runner.ts`)
  const { pack } = await import(`${root}/packages/stacks/src/layout.ts`)
  const { csv, xlsx } = await import(`${root}/packages/stacks/src/export.ts`)

  const sqlite = new Database(':memory:')
  sqlite.run('CREATE TABLE orders (id INTEGER PRIMARY KEY, total INTEGER, status TEXT, plan TEXT, created_at TEXT)')
  const insert = sqlite.prepare('INSERT INTO orders (total, status, plan, created_at) VALUES (?, ?, ?, ?)')
  const plans = ['free', 'hobby', 'pro']
  sqlite.transaction(() => {
    for (let n = 0; n < 10000; n++) {
      const day = String((n % 28) + 1).padStart(2, '0')
      const hour = String(n % 24).padStart(2, '0')
      insert.run(100 + (n % 50), n % 2 ? 'paid' : 'pending', plans[n % 3], `2026-07-${day} ${hour}:15:00`)
    }
  })()

  const registry = new Registry({
    order: {
      table: 'orders',
      measures: {
        revenue: { aggregate: 'sum', column: 'total' },
        orders: { aggregate: 'count' },
      },
      dimensions: { status: 'status', plan: 'plan' },
      time: { created: 'created_at' },
      relations: {},
    },
  })
  const db = { unsafe: async (sql: string, params: unknown[] = []) => sqlite.query(sql).all(...(params as any[])) }
  const compiler = new Compiler(registry, db, 'sqlite')
  const runner = new Runner(compiler)

  const groupedRun = () => compiler.run({ model: 'order', measure: 'revenue', dimension: { key: 'status' } })
  const tzSeriesRun = () => compiler.run({
    model: 'order',
    measure: 'revenue',
    time: { key: 'created', grain: 'day' },
    timezone: 'America/New_York',
  })
  const multiSeriesRun = () => compiler.run({
    model: 'order',
    measure: 'revenue',
    time: { key: 'created', grain: 'day' },
    dimension: { key: 'plan' },
    timezone: 'America/New_York',
  })

  const blocks = [
    { id: 1, title: 'Revenue', kind: 'big_number' as const, x: 0, y: 0, w: 4, h: 2, query: { model: 'order', measure: 'revenue' } },
    { id: 2, title: 'Daily', kind: 'line' as const, x: 4, y: 0, w: 8, h: 4, query: { model: 'order', measure: 'revenue', time: { key: 'created', grain: 'day' as const } } },
    { id: 3, title: 'By status', kind: 'bar' as const, x: 0, y: 4, w: 6, h: 4, query: { model: 'order', measure: 'revenue', dimension: { key: 'status' } } },
    { id: 4, title: 'By plan', kind: 'donut' as const, x: 6, y: 4, w: 6, h: 4, query: { model: 'order', measure: 'orders', dimension: { key: 'plan' } } },
  ]
  const reportRun = () => runner.report(blocks, 'America/New_York')
  const sampleBlocks = await reportRun()
  const packRun = () => pack(blocks.map(b => ({ id: b.id, x: b.x, y: b.y, w: b.w, h: b.h })))
  const exportRun = () => ({
    csvLen: csv(sampleBlocks).length,
    xlsxLen: typeof xlsx === 'function' ? xlsx(sampleBlocks).byteLength : 0,
  })

  return [
    {
      name: 'report revenue grouped over 10000 rows',
      run: groupedRun,
      verify: async () => {
        const result = await groupedRun()
        assert.equal(result.total, 1245000)
      },
    },
    {
      name: 'report tz-bucketed time-series over 10000 rows',
      run: tzSeriesRun,
      verify: async () => {
        const result = await tzSeriesRun()
        assert.equal(result.total, 1245000)
        assert.ok(result.series[0]!.points.length >= 28)
      },
    },
    {
      name: 'report multi-series time + dimension over 10000 rows',
      run: multiSeriesRun,
      verify: async () => {
        const result = await multiSeriesRun()
        assert.equal(result.series.length, 3)
        assert.equal(result.total, 1245000)
      },
    },
    {
      name: 'runner 4-block report + grid pack',
      run: async () => {
        packRun()
        return reportRun()
      },
      verify: async () => {
        const result = await reportRun()
        assert.equal(result.length, 4)
        assert.equal(packRun().length, 4)
      },
    },
    {
      name: 'export csv and xlsx workbook',
      run: exportRun,
      verify: () => {
        const { csvLen, xlsxLen } = exportRun()
        assert.ok(csvLen > 100)
        if (typeof xlsx === 'function') assert.ok(xlsxLen > 500)
      },
      teardown: () => {
        sqlite.close()
      },
    },
  ]
}
