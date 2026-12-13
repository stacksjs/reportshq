import type { ReportStore, ReportSummary, StoredBlock } from '../src'
import { Database } from 'bun:sqlite'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import {
  Compiler,
  createHandlers,
  csv,
  Registry,
  reportRoutes,
  Runner,
  SemanticError,
  xlsx,
} from '../src'

function sqliteDb(sqlite: Database) {
  return {
    unsafe: async (sql: string, params: unknown[] = []) => sqlite.query(sql).all(...(params as any[])),
  }
}

describe('@reportshq/stacks Wave 3 hardening', () => {
  const sqlite = new Database(':memory:')

  beforeAll(() => {
    sqlite.run(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY,
        email TEXT NOT NULL,
        region TEXT,
        deleted_at TEXT
      );
      CREATE TABLE orders (
        id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL,
        parent_id INTEGER,
        total INTEGER NOT NULL,
        status TEXT,
        is_test INTEGER NOT NULL DEFAULT 0,
        created_at TEXT,
        deleted_at TEXT
      );
      CREATE TABLE notes (
        id INTEGER PRIMARY KEY,
        label TEXT NOT NULL
      );
    `)

    sqlite.run(`
      INSERT INTO users (id, email, region, deleted_at) VALUES
        (1, 'alice@example.com', 'us', NULL),
        (2, 'bob@example.com', 'eu', NULL),
        (3, 'deleted@example.com', 'us', '2026-07-01 00:00:00');

      INSERT INTO orders (id, user_id, parent_id, total, status, is_test, created_at, deleted_at) VALUES
        (1, 1, NULL, 100, 'paid',     0, '2026-07-10 10:00:00', NULL),
        (2, 1, 1,    200, 'paid',     0, '2026-07-11 10:00:00', NULL),
        (3, 2, 1,    150, 'refunded', 0, '2026-07-11 12:00:00', NULL),
        (4, 2, NULL, 50,  NULL,       0, '2026-07-12 01:30:00', NULL),
        (5, 1, NULL, 75,  '(none)',   0, '2026-07-12 02:00:00', NULL),
        (6, 1, NULL, 999, 'paid',     1, '2026-07-10 11:00:00', NULL),
        (7, 1, NULL, 888, 'paid',     0, '2026-07-10 12:00:00', '2026-07-10 13:00:00'),
        (8, 3, NULL, 300, 'paid',     0, '2026-07-10 14:00:00', NULL),
        (9, 1, NULL, 40,  'paid',     0, NULL,                  NULL);

      INSERT INTO notes (id, label) VALUES (1, 'alpha'), (2, 'beta');
    `)
  })

  afterAll(() => {
    sqlite.close()
  })

  const registry = new Registry({
    user: {
      table: 'users',
      softDeleteColumn: 'deleted_at',
      measures: {
        count: { aggregate: 'count' },
      },
      dimensions: {
        region: 'region',
        email: 'email',
      },
      time: {},
      relations: {},
    },
    order: {
      table: 'orders',
      softDeleteColumn: 'deleted_at',
      where: { is_test: 0 },
      measures: {
        revenue: { aggregate: 'sum', column: 'total', unit: 'currency' },
        avg_order: { aggregate: 'avg', column: 'total' },
        buyers: { aggregate: 'count_distinct', column: 'user_id' },
        count: { aggregate: 'count' },
      },
      dimensions: {
        status: 'status',
      },
      time: {
        placed: 'created_at',
      },
      relations: {
        customer: { table: 'users', foreignKey: 'user_id', ownerKey: 'id', fansOut: false },
        parent: { table: 'orders', foreignKey: 'parent_id', ownerKey: 'id', fansOut: false },
      },
    },
    note: {
      table: 'notes',
      measures: { count: { aggregate: 'count' } },
      dimensions: { label: 'label' },
      time: {},
      relations: {},
    },
  })

  const compiler = new Compiler(registry, sqliteDb(sqlite), 'sqlite')

  test('applies model softDeleteColumn and where scope automatically (and preserves NULL status)', async () => {
    // Rows 1,2,3,4,5,8,9 pass softDeleteColumn (row 7 deleted) and status != 'draft' (row 6 draft, NULL status row 4 survives).
    const res = await compiler.run({ model: 'order', measure: 'revenue' })
    expect(res.total).toBe(100 + 200 + 150 + 50 + 75 + 300 + 40)
  })

  test('supports self-joins via dimension.relation', async () => {
    const res = await compiler.run({
      model: 'order',
      measure: 'revenue',
      dimension: { model: 'order', relation: 'parent', key: 'status' },
    })
    // Orders 2 (200) and 3 (150) have parent=1 (status='paid'); others have NULL parent.
    const paidParent = res.series.find(s => s.key === 'paid')
    expect(paidParent?.total).toBe(350)
  })

  test('computes exact count_distinct overall and per-series totals without double-counting across buckets', async () => {
    // User 1 appears on 2026-07-10 AND 2026-07-11 AND 2026-07-12.
    // Summing daily distinct counts would overcount user 1; exact total must be 3 (users 1, 2, 3).
    const res = await compiler.run({
      model: 'order',
      measure: 'buyers',
      time: { key: 'placed' },
      grain: 'day',
      from: '2026-07-10',
      to: '2026-07-12',
    })
    expect(res.total).toBe(3)
    expect(res.series[0]!.total).toBe(3)
  })

  test('separates NULL dimension values from literal "(none)" and excludes NULL timestamps from time-series', async () => {
    const dim = await compiler.run({
      model: 'order',
      measure: 'revenue',
      dimension: { key: 'status' },
      from: '2026-07-12',
      to: '2026-07-12',
    })
    // Row 4 has NULL status (50), row 5 has literal '(none)' (75); total must include both without collision!
    expect(dim.total).toBe(125)
    expect(dim.series.length).toBe(2)

    const ts = await compiler.run({
      model: 'order',
      measure: 'revenue',
      time: { key: 'placed' },
      grain: 'day',
    })
    // Row 9 has NULL created_at (total=40) and must be excluded from time-series buckets.
    expect(ts.series[0]!.points.every(p => p.t !== '(none)' && p.t !== null)).toBe(true)
    expect(ts.total).toBe(100 + 200 + 150 + 50 + 75 + 300)
  })

  test('date-only to bound is inclusive end-of-day in report timezone and rejects from > to', async () => {
    // 2026-07-12 01:30:00 UTC is 2026-07-11 21:30:00 in America/New_York (EDT, UTC-4).
    const ny = await compiler.run({
      model: 'order',
      measure: 'revenue',
      from: '2026-07-11',
      to: '2026-07-11',
    }, 'America/New_York')
    // Orders on NY 2026-07-11: #2 (200), #3 (150), #4 (50 at 01:30Z), #5 (75 at 02:00Z).
    expect(ny.total).toBe(475)

    await expect(compiler.run({
      model: 'order',
      measure: 'revenue',
      from: '2026-07-15',
      to: '2026-07-10',
    })).rejects.toThrow(SemanticError)
  })

  test('supports related-model filters and applies joined model softDeleteColumn', async () => {
    const usOnly = await compiler.run({
      model: 'order',
      measure: 'revenue',
      filters: [{ model: 'user', relation: 'customer', key: 'region', op: '=', value: 'us' }],
      from: '2026-07-10',
      to: '2026-07-12',
    })
    // User 1 (us, active): orders 1 (100), 2 (200), 5 (75) = 375.
    // User 3 (us, soft-deleted): order 8 (300) MUST be excluded by user.softDeleteColumn!
    expect(usOnly.total).toBe(375)
  })

  test('supports contains, starts_with, and not_in filter operators', async () => {
    const starts = await compiler.run({
      model: 'order',
      measure: 'revenue',
      filters: [{ key: 'status', op: 'starts_with', value: 'ref' }],
    })
    expect(starts.total).toBe(150)

    const contains = await compiler.run({
      model: 'order',
      measure: 'revenue',
      filters: [{ key: 'status', op: 'contains', value: 'ai' }],
      from: '2026-07-10',
      to: '2026-07-11',
    })
    expect(contains.total).toBe(100 + 200 + 300)

    const notIn = await compiler.run({
      model: 'order',
      measure: 'revenue',
      filters: [{ key: 'status', op: 'not_in', value: ['refunded'] }],
      from: '2026-07-10',
      to: '2026-07-11',
    })
    expect(notIn.total).toBe(100 + 200 + 300)
  })

  test('compare with empty current avg period yields null change and respects limit ungrouped parity', async () => {
    // Empty current window (2026-07-13..2026-07-14) vs prior window with rows: avg should not report -100%.
    const emptyAvg = await compiler.run({
      model: 'order',
      measure: 'avg_order',
      from: '2026-07-13',
      to: '2026-07-14',
      compare: true,
    })
    expect(emptyAvg.comparison).toEqual({ change: null })

    // Compare with limit:1 must still compare ungrouped current vs ungrouped prior.
    const limitedCompare = await compiler.run({
      model: 'order',
      measure: 'revenue',
      dimension: { key: 'status' },
      limit: 1,
      from: '2026-07-11',
      to: '2026-07-11',
      compare: true,
    })
    // Prior day (2026-07-10): orders 1 (100) + 8 (300) = 400. Current day (2026-07-11): orders 2 (200) + 3 (150) = 350.
    // Ungrouped change ratio: (350 - 400) / 400 = -0.125.
    expect(limitedCompare.comparison?.change).toBeCloseTo(-0.125, 4)
  })

  test('enforces bind parameter budget and refuses prototype keys & ambiguous relations', async () => {
    const huge = Array.from({ length: 100 }, (_, i) => `v${i}`)
    await expect(compiler.run({
      model: 'order',
      measure: 'revenue',
      filters: Array.from({ length: 10 }, () => ({ key: 'status', op: 'in' as const, value: huge })),
    })).rejects.toThrow(SemanticError)

    await expect(compiler.run({
      model: '__proto__',
      measure: 'revenue',
    })).rejects.toThrow(SemanticError)

    const ambiguous = new Registry({
      ticket: {
        table: 'tickets',
        measures: { count: { aggregate: 'count' } },
        dimensions: {},
        time: {},
        relations: {
          author: { table: 'users', foreignKey: 'author_id', ownerKey: 'id', fansOut: false },
          assignee: { table: 'users', foreignKey: 'assignee_id', ownerKey: 'id', fansOut: false },
        },
      },
      user: {
        table: 'users',
        measures: { count: { aggregate: 'count' } },
        dimensions: { email: 'email' },
        time: {},
        relations: {},
      },
    })
    expect(() => ambiguous.relation('ticket', 'user')).toThrow(SemanticError)
  })

  test('Registry.choices() exposes measureMeta, relations, and operators', () => {
    const choices = registry.choices()
    expect(choices.operators).toContain('contains')
    expect(choices.operators).toContain('starts_with')
    expect(choices.operators).toContain('not_in')
    const orderChoice = choices.models.find(m => m.key === 'order')
    expect(orderChoice?.measureMeta?.revenue?.unit).toBe('currency')
    expect(orderChoice?.relations?.some(r => r.name === 'customer' && r.table === 'users')).toBe(true)
  })

  test('Runner skips report-level range on timeless models and isolates throwing onError hooks', async () => {
    const runner = new Runner(compiler, {
      onError: () => {
        throw new Error('observer boom')
      },
    })
    const blocks: StoredBlock[] = [
      { id: 1, kind: 'big_number', title: 'Notes', x: 99, y: 9999, w: 99, h: 99, query: { model: 'note', measure: 'count' } },
    ]
    const rendered = await runner.report(blocks, 'UTC', { from: '2026-07-01', to: '2026-07-31' })
    expect(rendered[0]!.error).toBeNull()
    expect(rendered[0]!.total).toBe(2)
    expect(rendered[0]!.x).toBeLessThanOrEqual(11)
    expect(rendered[0]!.w).toBeLessThanOrEqual(12)
  })

  test('xlsx() builds a valid ZIP/OOXML workbook and download handler serves it', async () => {
    const runner = new Runner(compiler)
    const rendered = await runner.report([
      { id: 1, kind: 'bar', title: '=SUM(A1)', query: { model: 'order', measure: 'revenue', dimension: { key: 'status' } } },
    ])

    const bytes = xlsx(rendered)
    expect(bytes).toBeInstanceOf(Uint8Array)
    // ZIP local file header magic PK\x03\x04
    expect(bytes[0]).toBe(0x50)
    expect(bytes[1]).toBe(0x4B)
    expect(bytes[2]).toBe(0x03)
    expect(bytes[3]).toBe(0x04)

    const text = new TextDecoder('latin1').decode(bytes)
    expect(text).toContain('xl/workbook.xml')
    expect(text).toContain('xl/worksheets/sheet1.xml')

    // Formula neutralization in CSV as well
    const csvOut = csv(rendered)
    expect(csvOut).toContain("'=SUM(A1)")

    // Full HTTP route download('xlsx') + saveBlock unit/currency/invert
    let savedPatch: Record<string, unknown> | undefined
    const report: ReportSummary = { id: 1, slug: 'sales', name: 'Sales', status: 'published' }
    const store: ReportStore = {
      list: async () => [report],
      find: async slug => slug === 'sales' ? report : null,
      blocks: async () => [{ id: 1, kind: 'big_number', title: 'Rev', query: { model: 'order', measure: 'revenue' } }],
      saveLayout: async () => {},
      addBlock: async () => ({ id: 2, kind: 'big_number' }),
      saveBlock: async (_reportId, _blockId, patch) => {
        savedPatch = patch as Record<string, unknown>
      },
      removeBlock: async () => {},
      publish: async () => {},
    }
    const handlers = createHandlers(store, runner, registry)
    const routes = reportRoutes(handlers)

    const dlRoute = routes.find(r => r.name === 'reportshq.download')!
    const dl = await dlRoute.handle({ params: { slug: 'sales', format: 'XLSX' }, query: {} }) as { body: Uint8Array, headers: Record<string, string> }
    expect(dl.headers['Content-Type']).toContain('spreadsheetml.sheet')
    expect(dl.body).toBeInstanceOf(Uint8Array)
    expect(dl.body[0]).toBe(0x50)

    const saveRoute = routes.find(r => r.name === 'reportshq.blocks.save')!
    await saveRoute.handle({
      params: { slug: 'sales', block: '1' },
      body: { unit: 'currency', currency: 'eur', invert: true },
    })
    expect(savedPatch).toEqual({ unit: 'currency', currency: 'EUR', invert: true })

    // Empty saveBlock patch must be rejected (400 BadRequest)
    await expect(saveRoute.handle({
      params: { slug: 'sales', block: '1' },
      body: {},
    })).rejects.toThrow()
  })
})

const isPostgres = process.env.DB_CONNECTION === 'postgres'

describe.skipIf(!isPostgres)('@reportshq/stacks real Postgres compiler integration', () => {
  test('compiles and runs TZ-bucketed, count_distinct, and softDeleteColumn queries against Postgres', async () => {
    const { db } = await import('@stacksjs/database')
    const table = `rhq_pg_orders_${Date.now()}`
    await db.unsafe(`
      CREATE TEMP TABLE ${table} (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        total INTEGER NOT NULL,
        status TEXT,
        created_at TIMESTAMPTZ,
        deleted_at TIMESTAMPTZ
      )
    `)
    await db.unsafe(`
      INSERT INTO ${table} (user_id, total, status, created_at, deleted_at) VALUES
        (1, 100, 'paid', '2026-07-10 10:00:00+00', NULL),
        (1, 200, 'paid', '2026-07-11 02:30:00+00', NULL),
        (2, 150, 'paid', '2026-07-11 14:00:00+00', NULL),
        (3, 999, 'paid', '2026-07-10 12:00:00+00', '2026-07-10 13:00:00+00')
    `)

    const pgRegistry = new Registry({
      order: {
        table,
        softDeleteColumn: 'deleted_at',
        measures: {
          revenue: { aggregate: 'sum', column: 'total' },
          buyers: { aggregate: 'count_distinct', column: 'user_id' },
        },
        dimensions: { status: 'status' },
        time: { placed: { column: 'created_at', tz: true } },
        relations: {},
      },
    })
    const pgCompiler = new Compiler(pgRegistry, db, 'postgres')

    const res = await pgCompiler.run({
      model: 'order',
      measure: 'buyers',
      time: { key: 'placed' },
      grain: 'day',
      from: '2026-07-10',
      to: '2026-07-11',
    }, 'America/New_York')
    // User 3 is soft-deleted; user 1 appears across two days, exact distinct count is 2.
    expect(res.total).toBe(2)

    const rev = await pgCompiler.run({
      model: 'order',
      measure: 'revenue',
      from: '2026-07-10',
      to: '2026-07-10',
    }, 'America/New_York')
    // 2026-07-11 02:30+00 is 2026-07-10 22:30 EDT, so NY 2026-07-10 holds 100 + 200 = 300!
    expect(rev.total).toBe(300)
  })
})
