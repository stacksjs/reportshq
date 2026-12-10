import assert from 'node:assert/strict'
import type { Workload } from './run'

export async function workloads(root: string): Promise<Workload[]> {
  const { Database } = await import('bun:sqlite')
  const { Registry } = await import(`${root}/packages/stacks/src/semantic.ts`)
  const { Compiler } = await import(`${root}/packages/stacks/src/compiler.ts`)
  const sqlite = new Database(':memory:')
  sqlite.run('CREATE TABLE orders (id INTEGER PRIMARY KEY, total INTEGER, status TEXT)')
  const insert = sqlite.prepare('INSERT INTO orders (total, status) VALUES (?, ?)')
  sqlite.transaction(() => {
    for (let n = 0; n < 10000; n++) insert.run(100, n % 2 ? 'paid' : 'pending')
  })()
  const registry = new Registry({ order: { table: 'orders', measures: { revenue: { aggregate: 'sum', column: 'total' } }, dimensions: { status: 'status' }, time: {}, relations: {} } })
  const compiler = new Compiler(registry, { unsafe: async (sql: string, params: any[] = []) => sqlite.query(sql).all(...params) }, 'sqlite')
  const run = () => compiler.run({ model: 'order', measure: 'revenue', dimension: { key: 'status' } })
  return [{ name: 'report revenue grouped over 10000 rows', run, verify: async () => {
    const result = await run()
    assert.equal(result.total, 1000000)
  } }]
}
