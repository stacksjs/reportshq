import type { Queryable, ReportStore, StoredBlock } from '../src/types'
import { Database } from 'bun:sqlite'
import { describe, expect, it } from 'bun:test'
import { Compiler } from '../src/compiler'
import { resolveConfig } from '../src/config'
import { elementHtml } from '../src/elements'
import { createHandlers } from '../src/http/handlers'
import { isBadRequest, isReadOnly, reportRoutes } from '../src/http/routes'
import { pack } from '../src/layout'
import { License } from '../src/license'
import { Runner } from '../src/runner'
import { Registry } from '../src/semantic'

function makeSqliteDb(): { db: Database, queryable: Queryable } {
  const db = new Database(':memory:')
  db.exec(`
    CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT, segment TEXT);
    CREATE TABLE orders (id INTEGER PRIMARY KEY, customer_id INTEGER, total_cents INTEGER, status TEXT, created_at TEXT);
    CREATE TABLE order_items (id INTEGER PRIMARY KEY, order_id INTEGER, qty INTEGER, amount_cents INTEGER);

    INSERT INTO customers VALUES (1, 'Acme', 'enterprise'), (2, 'Beta', 'smb');
    INSERT INTO orders VALUES
      (1, 1, 1000, 'paid', '2026-08-03T10:00:00Z'),
      (2, 1, 3000, 'paid', '2026-08-03T14:00:00Z'),
      (3, 2, 2000, 'paid', '2026-08-04T09:00:00Z'),
      (4, NULL, 4000, NULL, '2026-08-04T15:00:00Z');
    INSERT INTO order_items VALUES
      (1, 1, 2, 500),
      (2, 1, 1, 500),
      (3, 2, 3, 3000);
  `)

  const queryable: Queryable = {
    async unsafe(sql: string, bindings: unknown[] = []) {
      return db.prepare(sql).all(...(bindings as any[])) as Record<string, unknown>[]
    },
  }

  return { db, queryable }
}

function makeRegistry(): Registry {
  return new Registry({
    customers: {
      table: 'customers',
      measures: { count: { aggregate: 'count' } },
      time: {},
      dimensions: {
        name: 'name',
        segment: 'segment',
      },
      relations: {
        orders: { table: 'orders', foreignKey: 'id', ownerKey: 'customer_id', fansOut: true },
      },
    },
    orders: {
      table: 'orders',
      measures: {
        revenue: { column: 'total_cents', aggregate: 'sum', unit: 'currency' },
        avg_order: { column: 'total_cents', aggregate: 'avg' },
        min_order: { column: 'total_cents', aggregate: 'min' },
        max_order: { column: 'total_cents', aggregate: 'max' },
        count: { aggregate: 'count' },
      },
      time: {
        created_at: 'created_at',
      },
      dimensions: {
        status: 'status',
      },
      relations: {
        customers: { table: 'customers', foreignKey: 'customer_id', ownerKey: 'id', fansOut: false },
        order_items: { table: 'order_items', foreignKey: 'id', ownerKey: 'order_id', fansOut: true },
      },
    },
    order_items: {
      table: 'order_items',
      measures: {
        qty: { column: 'qty', aggregate: 'sum' },
      },
      time: {},
      dimensions: {},
      relations: {
        orders: { table: 'orders', foreignKey: 'order_id', ownerKey: 'id', fansOut: false },
      },
    },
  })
}

function makeSpyQueryable(): { queryable: Queryable, calls: Array<{ sql: string, bindings: unknown[] }> } {
  const calls: Array<{ sql: string, bindings: unknown[] }> = []
  return {
    calls,
    queryable: {
      async unsafe(sql: string, bindings: unknown[] = []) {
        calls.push({ sql, bindings })
        return [{ t: '2026-08-03T00:00:00Z', value: 100, _n: 2 }]
      },
    },
  }
}

describe('@reportshq/stacks hardening', () => {
  describe('compiler dialects, joins, aggregates, and safety', () => {
    it('compiles Postgres SQL with $N placeholders and AT TIME ZONE', async () => {
      const { queryable, calls } = makeSpyQueryable()
      const compiler = new Compiler(makeRegistry(), queryable, 'postgres')

      await compiler.run({
        model: 'orders',
        measure: 'revenue',
        time: { key: 'created_at' },
        grain: 'day',
        filters: [{ key: 'status', op: '=', value: 'paid' }],
        from: '2026-08-01T00:00:00Z',
        to: '2026-08-05T00:00:00Z',
      }, 'Europe/Berlin')

      expect(calls).toHaveLength(1)
      expect(calls[0].sql).toContain(`AT TIME ZONE 'Europe/Berlin'`)
      expect(calls[0].sql).toContain('$1')
      expect(calls[0].sql).toContain('$2')
      expect(calls[0].sql).toContain('$3')
      expect(calls[0].sql).not.toContain('?')
      expect(calls[0].bindings).toEqual(['2026-08-01T00:00:00Z', '2026-08-05T00:00:00Z', 'paid'])
    })

    it('compiles MySQL SQL with backtick quoting and CONVERT_TZ', async () => {
      const { queryable, calls } = makeSpyQueryable()
      const compiler = new Compiler(makeRegistry(), queryable, 'mysql')

      await compiler.run({
        model: 'orders',
        measure: 'revenue',
        time: { key: 'created_at' },
        grain: 'day',
        from: '2026-01-15T00:00:00Z',
      }, 'America/New_York')

      expect(calls).toHaveLength(1)
      expect(calls[0].sql).toContain('`orders`.`total_cents`')
      expect(calls[0].sql).toContain(`CONVERT_TZ(\`orders\`.\`created_at\`, '+00:00', '-05:00')`)
    })

    it('computes accurate weighted avg, min, and max totals across groups', async () => {
      const { queryable } = makeSqliteDb()
      const compiler = new Compiler(makeRegistry(), queryable, 'sqlite')

      // Day 1: 1000, 3000 (avg 2000, n=2); Day 2: 2000, 4000 (avg 3000, n=2) -> overall avg 2500
      const avg = await compiler.run({
        model: 'orders',
        measure: 'avg_order',
        time: { key: 'created_at' },
        grain: 'day',
      })
      expect(avg.total).toBe(2500)

      const min = await compiler.run({
        model: 'orders',
        measure: 'min_order',
        time: { key: 'created_at' },
        grain: 'day',
      })
      expect(min.total).toBe(1000)

      const max = await compiler.run({
        model: 'orders',
        measure: 'max_order',
        time: { key: 'created_at' },
        grain: 'day',
      })
      expect(max.total).toBe(4000)
    })

    it('returns multiple series when both time and dimension are requested', async () => {
      const { queryable } = makeSqliteDb()
      const compiler = new Compiler(makeRegistry(), queryable, 'sqlite')

      const result = await compiler.run({
        model: 'orders',
        measure: 'revenue',
        time: { key: 'created_at' },
        grain: 'day',
        dimension: { model: 'customers', key: 'segment' },
      })

      expect(result.series.length).toBe(3) // enterprise, smb, (none) via LEFT JOIN
      expect(result.total).toBe(10000)
      const enterprise = result.series.find(s => s.key === 'enterprise')
      expect(enterprise?.total).toBe(4000)
      const none = result.series.find(s => s.key === '(none)')
      expect(none?.total).toBe(4000)
    })

    it('refuses count across a fansOut relation to prevent fan-out duplication', async () => {
      const { queryable } = makeSqliteDb()
      const compiler = new Compiler(makeRegistry(), queryable, 'sqlite')

      await expect(compiler.run({
        model: 'customers',
        measure: 'count',
        dimension: { model: 'orders', key: 'status' },
      })).rejects.toThrow(/count each customers more than once/i)
    })

    it('refuses Object.prototype property names as models, measures, dimensions, or operators', async () => {
      const { queryable } = makeSqliteDb()
      const compiler = new Compiler(makeRegistry(), queryable, 'sqlite')

      await expect(compiler.run({ model: 'toString', measure: 'revenue' })).rejects.toThrow()
      await expect(compiler.run({ model: 'orders', measure: 'constructor' })).rejects.toThrow()
      await expect(compiler.run({ model: 'orders', measure: 'revenue', dimension: { key: 'valueOf' } })).rejects.toThrow()
      await expect(compiler.run({
        model: 'orders',
        measure: 'revenue',
        filters: [{ key: 'status', op: 'toString', value: 'paid' }],
      })).rejects.toThrow()
    })

    it('handles != with NULL rows, escapes LIKE wildcards, caps filters, and applies default LIMIT', async () => {
      const { queryable, calls } = makeSpyQueryable()
      const compiler = new Compiler(makeRegistry(), queryable, 'sqlite')

      // != includes NULL rows
      const real = makeSqliteDb()
      const realCompiler = new Compiler(makeRegistry(), real.queryable, 'sqlite')
      const neq = await realCompiler.run({
        model: 'orders',
        measure: 'revenue',
        filters: [{ key: 'status', op: '!=', value: 'paid' }],
      })
      // Order 4 has status NULL and total_cents 4000
      expect(neq.total).toBe(4000)

      // LIKE escaping
      await compiler.run({
        model: 'orders',
        measure: 'revenue',
        dimension: { key: 'status' },
        filters: [{ key: 'status', op: 'contains', value: '100%_off\\deal' }],
      })
      expect(calls[0].sql).toContain(`ESCAPE '\\'`)
      expect(calls[0].bindings[0]).toBe('%100\\%\\_off\\\\deal%')
      expect(calls[0].sql).toContain('LIMIT 500')

      // Filter cap (> 50)
      const tooMany = Array.from({ length: 51 }, () => ({ key: 'status', op: '=', value: 'paid' }))
      await expect(compiler.run({
        model: 'orders',
        measure: 'revenue',
        filters: tooMany,
      })).rejects.toThrow(/at most 50 filters/i)
    })

    it('rejects unsupported aggregates in Registry', () => {
      expect(() => new Registry({
        bad: {
          table: 'bad',
          measures: { x: { column: 'a', aggregate: 'median' as any } },
          time: {},
          dimensions: {},
        },
      })).toThrow(/unknown aggregate/i)
    })
  })

  describe('layout packing hardening', () => {
    it('does not hang on extreme y coordinates and clamps oversized values', () => {
      const start = performance.now()
      const packed = pack([
        { id: 1, x: 0, y: 0, w: 6, h: 4 },
        { id: 2, x: 0, y: 1e9, w: 6, h: 999 },
      ])
      expect(performance.now() - start).toBeLessThan(100)
      expect(packed[1].h).toBeLessThanOrEqual(100)
    })

    it('pins the moved block even when its id matches after sorting and supports predicate pinning', () => {
      const packed = pack([
        { id: 'a', x: 0, y: 0, w: 6, h: 3 },
        { id: 'b', x: 0, y: 1, w: 6, h: 3 },
      ], b => b.id === 'b')

      const blockB = packed.find(b => b.id === 'b')!
      const blockA = packed.find(b => b.id === 'a')!
      expect(blockB.y).toBe(1)
      expect(blockA.y).toBe(4)
    })
  })

  describe('elements, license, config, runner, and HTTP handlers', () => {
    it('renders area variant, forwards unit/currency/invert, and drops unexpected fields', () => {
      const areaHtml = elementHtml({
        kind: 'area',
        title: 'Growth',
        x: 0,
        y: 0,
        w: 6,
        h: 4,
        series: [],
        total: 100,
        error: null,
        unit: 'currency',
        currency: 'USD',
        invert: true,
        secret: 'never-leak',
      } as any)

      expect(areaHtml).toContain('<stacks-line-chart ')
      expect(areaHtml).toContain('variant="area"')
      expect(areaHtml).toContain('unit="currency"')
      expect(areaHtml).toContain('currency="USD"')
      expect(areaHtml).toContain('invert="true"')
      expect(areaHtml).not.toContain('never-leak')
    })

    it('trims surrounding whitespace on license keys', () => {
      const key = `  rhq_lic_${'a'.repeat(32)}\n`
      expect(new License(key).valid()).toBe(true)
    })

    it('clones middleware arrays in resolveConfig so callers cannot mutate defaults', () => {
      const a = resolveConfig({ models: {} })
      a.routes.middleware.push('mutated')
      const b = resolveConfig({ models: {} })
      expect(b.routes.middleware).toEqual(['auth'])
    })

    it('bounds runner concurrency and invokes custom onError without leaking internals', async () => {
      const { queryable } = makeSqliteDb()
      const registry = makeRegistry()
      const compiler = new Compiler(registry, queryable, 'sqlite')
      const errors: unknown[] = []
      const runner = new Runner(compiler, {
        concurrency: 2,
        onError: err => errors.push(err),
      })

      const blocks = await runner.report([
        { id: 1, kind: 'big_number', title: 'Rev', unit: 'currency', currency: 'USD', query: { model: 'orders', measure: 'revenue' }, x: 0, y: 0, w: 3, h: 2 },
        { id: 2, kind: 'bar', title: 'Bad', query: { model: 'nope', measure: 'revenue' }, x: 3, y: 0, w: 3, h: 2 },
      ])

      expect(blocks[0].total).toBe(10000)
      expect(blocks[0].unit).toBe('currency')
      expect(blocks[0].currency).toBe('USD')
      expect(blocks[1].error).toContain('No model called')
      // SemanticError is a refusal, not an unexpected error
      expect(errors).toHaveLength(0)

      // Unexpected DB crash triggers onError and returns generic message
      const crashingRunner = new Runner(new Compiler(registry, {
        async unsafe() { throw new Error('sqlite disk full internal path /var/lib/secret') },
      }, 'sqlite'), { onError: err => errors.push(err) })
      const crashed = await crashingRunner.report([
        { id: 3, kind: 'bar', title: 'Crash', query: { model: 'orders', measure: 'revenue' }, x: 0, y: 0, w: 4, h: 4 },
      ])
      expect(crashed[0].error).toBe('This block could not be calculated.')
      expect(errors).toHaveLength(1)
    })

    it('supports ReadOnly/BadRequest guards, partial saveLayout merges, and DELETE block route', async () => {
      const { queryable } = makeSqliteDb()
      const registry = makeRegistry()
      const runner = new Runner(new Compiler(registry, queryable, 'sqlite'))

      const blocks: StoredBlock[] = [
        { id: 1, kind: 'big_number', title: 'A', query: { model: 'orders', measure: 'revenue' }, x: 0, y: 0, w: 4, h: 3 },
        { id: 2, kind: 'bar', title: 'B', query: { model: 'orders', measure: 'count' }, x: 4, y: 0, w: 4, h: 3 },
      ]

      const readOnlyHandlers = createHandlers({
        async list() { return [{ id: 1, name: 'R', slug: 'r' }] },
        async find(slug) { return slug === 'r' ? { id: 1, name: 'R', slug: 'r' } : null },
        async blocks() { return blocks },
      }, runner, registry)

      let roError: unknown
      try {
        await readOnlyHandlers.saveLayout('r', [])
      }
      catch (err) {
        roError = err
      }
      expect(isReadOnly(roError)).toBe(true)

      let savedLayout: StoredBlock[] = []
      let deletedId: number | null = null
      const writableStore: ReportStore = {
        async list() { return [{ id: 1, name: 'R', slug: 'r' }] },
        async find(slug) { return slug === 'r' ? { id: 1, name: 'R', slug: 'r' } : null },
        async blocks() { return blocks },
        async addBlock(_rid, block) { return { ...block, id: 99 } },
        async saveBlock(_rid, bid, patch) { return { ...blocks[0], id: bid, ...patch } },
        async removeBlock(_rid, bid) { deletedId = bid },
        async publish() {},
        async saveLayout(_id, layout) { savedLayout = layout },
      }
      const handlers = createHandlers(writableStore, runner, registry)

      // Partial layout preserves omitted block 2 and pins moved block 1
      const res = await handlers.saveLayout('r', [
        { id: 1, x: 0, y: 0, w: 6, h: 4 },
        { id: 1, x: 2, y: 0, w: 6, h: 4 }, // duplicate id takes last
      ], 1)
      expect(res.layout).toHaveLength(2)
      expect(res.blocks).toHaveLength(2)
      expect(savedLayout.find(b => b.id === 1)?.x).toBe(2)

      // Non-array layout returns BadRequest
      let badReqErr: unknown
      try {
        await handlers.saveLayout('r', 'invalid' as any)
      }
      catch (err) {
        badReqErr = err
      }
      expect(isBadRequest(badReqErr)).toBe(true)

      // Invalid blockId through routes returns NotFound
      const routes = reportRoutes(handlers)
      const deleteRoute = routes.find(r => r.name === 'reportshq.blocks.delete')!
      expect(deleteRoute.method).toBe('delete')
      await expect(deleteRoute.handle({ params: { slug: 'r', block: 'not-a-number' } })).rejects.toThrow(/invalid block id/i)

      await deleteRoute.handle({ params: { slug: 'r', block: '2' } })
      expect(deletedId).toBe(2)
    })
  })
})
