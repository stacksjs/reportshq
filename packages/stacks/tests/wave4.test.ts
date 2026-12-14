import { Database } from 'bun:sqlite'
import { describe, expect, it } from 'bun:test'
import { Compiler } from '../src/compiler'
import { xlsx } from '../src/export'
import { createHandlers } from '../src/http/handlers'
import { Runner } from '../src/runner'
import { Registry } from '../src/semantic'
import type { ReportStore, ReportSummary } from '../src/http/handlers'
import type { StoredBlock } from '../src/runner'

function sqliteDb() {
  const raw = new Database(':memory:')
  return {
    raw,
    db: {
      async unsafe(sql: string, params: unknown[] = []) {
        return raw.query(sql).all(...(params as any[])) as Record<string, unknown>[]
      },
    },
  }
}

describe('@reportshq/stacks Wave 4 fixes', () => {
  it('Registry.choices() includes model table and resolved target models on relations', () => {
    const registry = new Registry({
      order: {
        table: 'orders',
        measures: { revenue: { column: 'total', aggregate: 'sum', unit: 'currency' } },
        dimensions: { status: 'status' },
        time: { placed: 'created_at' },
        relations: {
          customer: { table: 'customers', foreignKey: 'customer_id', ownerKey: 'id' },
        },
      },
      customer: {
        table: 'customers',
        measures: { count: { aggregate: 'count' } },
        dimensions: { country: 'country' },
        time: {},
      },
    })

    const choices = registry.choices()
    const order = choices.models.find(m => m.key === 'order')
    const customer = choices.models.find(m => m.key === 'customer')

    expect(order?.table).toBe('orders')
    expect(customer?.table).toBe('customers')
    expect(order?.relations).toEqual([
      { name: 'customer', table: 'customers', models: ['customer'], fansOut: false },
    ])
  })

  it('saveBlock() accepts query: null for note blocks without throwing 400', async () => {
    const saved: Array<{ reportId: number, blockId: number, patch: Partial<StoredBlock> }> = []
    const report: ReportSummary = { id: 1, name: 'Test', slug: 'test', status: 'draft' }
    const blocks: StoredBlock[] = [
      { id: 10, kind: 'note', title: 'Old', body: 'Hello', x: 0, y: 0, w: 4, h: 2 },
    ]
    const store: ReportStore = {
      async list() { return [report] },
      async find(slug) { return slug === 'test' ? report : null },
      async blocks() { return blocks },
      async saveLayout() {},
      async addBlock() { return { id: 11, kind: 'note', title: 'New', x: 0, y: 0, w: 4, h: 2 } },
      async removeBlock() {},
      async publish() {},
      async saveBlock(reportId, blockId, patch) {
        saved.push({ reportId, blockId, patch })
      },
    }

    const registry = new Registry({
      order: { table: 'orders', measures: { count: { aggregate: 'count' } }, dimensions: {}, time: {} },
    })
    const { db } = sqliteDb()
    const api = createHandlers(store, new Runner(new Compiler(registry, db)), registry)

    const res = await api.saveBlock('test', 10, { title: 'Updated Note', body: 'World', query: null as any })
    expect(res).toEqual({ saved: true })
    expect(saved).toHaveLength(1)
    expect(saved[0]!.patch.title).toBe('Updated Note')
    expect(saved[0]!.patch.body).toBe('World')
    expect(saved[0]!.patch.query).toBeUndefined()
  })

  it('keeps shaped.total and comparison.change consistent when LIMIT truncates grouped rows', async () => {
    const { raw, db } = sqliteDb()
    raw.exec(`
      CREATE TABLE orders (id INTEGER PRIMARY KEY, region TEXT, total INTEGER, created_at TEXT);
      INSERT INTO orders VALUES
        (1, 'us', 100, '2026-08-10T10:00:00Z'),
        (2, 'eu', 60,  '2026-08-11T10:00:00Z'),
        (3, 'uk', 40,  '2026-08-12T10:00:00Z'),
        (4, 'us', 50,  '2026-08-05T10:00:00Z'),
        (5, 'eu', 50,  '2026-08-06T10:00:00Z');
    `)

    const registry = new Registry({
      order: {
        table: 'orders',
        measures: { revenue: { column: 'total', aggregate: 'sum' } },
        dimensions: { region: 'region' },
        time: { placed: 'created_at' },
      },
    })
    const compiler = new Compiler(registry, db)

    // Current period [Aug 8, Aug 15) has total 200 across 3 regions; prior [Aug 1, Aug 8) has 100.
    // Even with limit: 1 (only 'us' = 100 returned in series), headline total must be full 200
    // so it agrees with comparison.change = +100% (200 vs 100).
    const res = await compiler.run({
      model: 'order',
      measure: 'revenue',
      dimension: { model: 'order', key: 'region' },
      limit: 1,
      from: '2026-08-08T00:00:00Z',
      to: '2026-08-15T00:00:00Z',
      compare: true,
    })

    expect(res.series).toHaveLength(1)
    expect(res.total).toBe(200)
    expect(res.comparison?.change).toBeCloseTo(1, 5)
  })

  it('supports filtering on time columns and case-insensitive contains/starts_with across dialects', async () => {
    const { raw, db } = sqliteDb()
    raw.exec(`
      CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT, created_at TEXT);
      INSERT INTO items VALUES
        (1, 'Widget Pro', '2026-08-01 09:00:00'),
        (2, 'Gadget Mini', '2026-08-10 09:00:00');
    `)

    const registry = new Registry({
      item: {
        table: 'items',
        measures: { count: { aggregate: 'count' } },
        dimensions: { name: 'name' },
        time: { created: 'created_at' },
      },
    })

    const sqliteCompiler = new Compiler(registry, db, 'sqlite')
    const res = await sqliteCompiler.run({
      model: 'item',
      measure: 'count',
      filters: [
        { key: 'name', op: 'contains', value: 'WIDGET' },
        { key: 'created', op: '<', value: '2026-08-05T00:00:00Z' },
      ],
    })
    expect(res.total).toBe(1)

    // Verify MySQL SQL uses LOWER(CAST(... AS CHAR)) for case-insensitive contains.
    const captured: string[] = []
    const mysqlCompiler = new Compiler(registry, {
      async unsafe(sql) {
        captured.push(sql)
        return [{ value: 1 }]
      },
    }, 'mysql')
    await mysqlCompiler.run({
      model: 'item',
      measure: 'count',
      filters: [{ key: 'name', op: 'starts_with', value: 'Wid' }],
    })
    expect(captured[0]).toContain('LOWER(CAST(`items`.`name` AS CHAR)) LIKE LOWER(?)')
  })

  it('handles timeout without unhandled rejection when the underlying query rejects later', async () => {
    const registry = new Registry({
      order: { table: 'orders', measures: { count: { aggregate: 'count' } }, dimensions: {}, time: {} },
    })
    const slowFailingDb = {
      unsafe() {
        return new Promise<Record<string, unknown>[]>((_resolve, reject) => {
          setTimeout(() => reject(new Error('late connection drop')), 150)
        })
      },
    }
    const runner = new Runner(new Compiler(registry, slowFailingDb), { timeoutMs: 100, onError: () => {} })
    const result = await runner.report([
      { id: 1, kind: 'big_number', title: 'Slow', x: 0, y: 0, w: 4, h: 3, query: { model: 'order', measure: 'count' } },
    ])
    expect(result[0]!.error).toBe('This block could not be calculated.')
    // Allow late rejection timer to fire; test fails if unhandledRejection occurs.
    await Bun.sleep(100)
  })

  it('guards Excel reserved History worksheet name in xlsx()', () => {
    const bytes = xlsx([{
      kind: 'big_number',
      title: 'Orders',
      x: 0,
      y: 0,
      w: 4,
      h: 3,
      series: [{ key: 'count', total: 5, points: [{ t: 'all', value: 5 }] }],
      total: 5,
      error: null,
    }], 'History')
    const decoded = new TextDecoder().decode(bytes)
    expect(decoded).toContain('name="History Report"')
    expect(decoded).not.toContain('name="History"')
  })
})
