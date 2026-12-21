import type { Db } from '../src/compiler'
import type { ReportStore } from '../src/http/handlers'
import type { StoredBlock } from '../src/runner'
import { Database } from 'bun:sqlite'
import { describe, expect, it } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  checkReports,
  Compiler,
  createHandlers,
  describeRegistryForPrompt,
  elementHtml,
  evaluateAlerts,
  MemoryCacheStore,
  MemoryRevisionStore,
  MemoryScheduleStore,
  MemoryShareStore,
  parseAndValidateAiQuery,
  Registry,
  reportRoutes,
  resolveDatePreset,
  RevisionService,
  Runner,
  ScheduleRunner,
  SemanticError,
  ShareService,
} from '../src/index'

function makeFixtureDb(): { db: Database, queryable: Db } {
  const db = new Database(':memory:')
  db.exec(`
    CREATE TABLE orders (
      id INTEGER PRIMARY KEY,
      team_id INTEGER,
      country TEXT,
      plan TEXT,
      status TEXT,
      total_cents INTEGER,
      cost_cents INTEGER,
      password_hash TEXT,
      created_at TEXT
    );

    INSERT INTO orders VALUES
      (1, 10, 'US', 'pro',   'paid',     10000, 3000, 'secret-1', '2026-01-05T10:00:00Z'),
      (2, 10, 'US', 'pro',   'paid',     20000, 6000, 'secret-2', '2026-01-06T14:00:00Z'),
      (3, 10, 'US', 'hobby', 'refunded',  5000, 2000, 'secret-3', '2026-01-07T09:00:00Z'),
      (4, 10, 'DE', 'pro',   'paid',     15000, 4500, 'secret-4', '2026-04-10T11:00:00Z'),
      (5, 10, 'FR', 'hobby', 'paid',      4000, 1200, 'secret-5', '2026-04-11T15:00:00Z'),
      (6, 10, 'GB', 'free',  'paid',      2000,  600, 'secret-6', '2026-04-12T16:00:00Z'),
      (7, 10, 'CA', 'hobby', 'paid',      1000,  300, 'secret-7', '2026-04-13T17:00:00Z'),
      (8, 20, 'US', 'pro',   'paid',     99999, 1000, 'secret-8', '2026-01-05T10:00:00Z'),
      (9, 10, 'US', 'pro',   'paid',     12000, 3600, 'secret-9', '2025-01-05T10:00:00Z');
  `)

  const queryable: Db = {
    async unsafe(sql: string, bindings: unknown[] = []) {
      return db.prepare(sql).all(...(bindings as any[])) as Record<string, unknown>[]
    },
  }

  return { db, queryable }
}

function makeRegistry(): Registry {
  return new Registry({
    orders: {
      table: 'orders',
      measures: {
        count: { aggregate: 'count' },
        revenue: { aggregate: 'sum', column: 'total_cents', unit: 'currency' },
        cost: { aggregate: 'sum', column: 'cost_cents', unit: 'currency' },
        paid_revenue: {
          aggregate: 'sum',
          column: 'total_cents',
          unit: 'currency',
          filter: [{ key: 'status', op: '=', value: 'paid' }],
        },
        paid_count: {
          aggregate: 'count',
          filter: [{ key: 'status', op: '=', value: 'paid' }],
        },
        aov: {
          formula: { op: 'ratio', left: 'paid_revenue', right: 'paid_count' },
          unit: 'currency',
        },
        conversion_rate: {
          formula: { op: 'ratio', left: 'paid_count', right: 'count' },
          unit: 'percent',
        },
        gross_profit: {
          formula: { op: 'subtract', left: 'revenue', right: 'cost' },
          unit: 'currency',
        },
      },
      dimensions: {
        country: 'country',
        plan: 'plan',
        status: 'status',
      },
      time: {
        created_at: 'created_at',
      },
      drillThroughColumns: ['id', 'country', 'plan', 'status', 'total_cents', 'created_at'],
      scope: (viewer: unknown) => {
        const teamId = (viewer as { teamId?: number } | null)?.teamId
        return teamId !== undefined ? { team_id: teamId } : undefined
      },
    },
  })
}

describe('Metabase parity features in @reportshq/stacks', () => {
  it('supports quarter, year, day_of_week, and hour_of_day grains across SQLite, Postgres, and MySQL', async () => {
    const { queryable } = makeFixtureDb()
    const registry = makeRegistry()
    const compiler = new Compiler(registry, queryable, 'sqlite')

    const quarterly = await compiler.run(
      { model: 'orders', measure: 'count', time: { key: 'created_at' }, grain: 'quarter', from: '2026-01-01', to: '2026-12-31' },
      'UTC',
      { scope: { team_id: 10 } },
    )
    expect(quarterly.series[0]?.points).toEqual([
      { t: '2026-Q1', value: 3 },
      { t: '2026-Q2', value: 4 },
    ])

    const yearly = await compiler.run(
      { model: 'orders', measure: 'count', time: { key: 'created_at' }, grain: 'year' },
      'UTC',
      { scope: { team_id: 10 } },
    )
    expect(yearly.series[0]?.points).toEqual([
      { t: '2025', value: 1 },
      { t: '2026', value: 7 },
    ])

    const dow = await compiler.run(
      { model: 'orders', measure: 'count', time: { key: 'created_at' }, grain: 'day_of_week', from: '2026-01-05', to: '2026-01-07' },
      'UTC',
      { scope: { team_id: 10 } },
    )
    // 2026-01-05 is Monday, 06 is Tue, 07 is Wed
    expect(dow.series[0]?.points).toEqual([
      { t: 'Mon', value: 1 },
      { t: 'Tue', value: 1 },
      { t: 'Wed', value: 1 },
    ])

    const hod = await compiler.run(
      { model: 'orders', measure: 'count', time: { key: 'created_at' }, grain: 'hour_of_day', from: '2026-01-05', to: '2026-01-06' },
      'UTC',
      { scope: { team_id: 10 } },
    )
    expect(hod.series[0]?.points).toEqual([
      { t: '10:00', value: 1 },
      { t: '14:00', value: 1 },
    ])

    // Verify Postgres & MySQL SQL dialect compilation for quarter/day_of_week
    const capturedPg: string[] = []
    const pgCompiler = new Compiler(registry, { async unsafe(sql) { capturedPg.push(sql); return [] } }, 'postgres')
    await pgCompiler.run({ model: 'orders', measure: 'count', time: { key: 'created_at' }, grain: 'quarter' }, 'UTC')
    await pgCompiler.run({ model: 'orders', measure: 'count', time: { key: 'created_at' }, grain: 'day_of_week' }, 'UTC')
    expect(capturedPg[0]).toContain(`date_trunc('quarter'`)
    expect(capturedPg[1]).toContain('EXTRACT(ISODOW FROM')

    const capturedMy: string[] = []
    const myCompiler = new Compiler(registry, { async unsafe(sql) { capturedMy.push(sql); return [] } }, 'mysql')
    await myCompiler.run({ model: 'orders', measure: 'count', time: { key: 'created_at' }, grain: 'quarter' }, 'UTC')
    expect(capturedMy[0]).toContain('QUARTER(')
  })

  it('computes filtered measures (CASE WHEN) and formula/ratio measures accurately, rejecting cycles', async () => {
    const { queryable } = makeFixtureDb()
    const registry = makeRegistry()
    const compiler = new Compiler(registry, queryable, 'sqlite')

    const paid = await compiler.run(
      { model: 'orders', measure: 'paid_revenue', from: '2026-01-01', to: '2026-01-31' },
      'UTC',
      { scope: { team_id: 10 } },
    )
    expect(paid.total).toBe(30000)

    const aov = await compiler.run(
      { model: 'orders', measure: 'aov', from: '2026-01-01', to: '2026-01-31' },
      'UTC',
      { scope: { team_id: 10 } },
    )
    expect(aov.total).toBe(15000)
    expect(aov.unit).toBe('currency')

    const conv = await compiler.run(
      { model: 'orders', measure: 'conversion_rate', from: '2026-01-01', to: '2026-01-31' },
      'UTC',
      { scope: { team_id: 10 } },
    )
    expect(conv.total).toBeCloseTo(2 / 3, 6)
    expect(conv.unit).toBe('percent')

    // Reject circular formula references on registration
    expect(() => new Registry({
      broken: {
        table: 'orders',
        measures: {
          a: { formula: { op: 'add', left: 'b', right: 'b' } },
          b: { formula: { op: 'add', left: 'a', right: 'a' } },
        },
        dimensions: {},
        time: {},
      },
    })).toThrow(SemanticError)
  })

  it('supports multi-measure queries, 2D pivot tables, Top-N + Other, sorting, cumulative, and rolling windows', async () => {
    const { queryable } = makeFixtureDb()
    const registry = makeRegistry()
    const compiler = new Compiler(registry, queryable, 'sqlite')

    // Multi-measure table
    const multi = await compiler.run(
      {
        model: 'orders',
        measure: 'revenue',
        measures: ['paid_revenue', 'count', 'aov'],
        dimension: { key: 'country' },
        from: '2026-01-01',
        to: '2026-12-31',
      },
      'UTC',
      { scope: { team_id: 10 } },
    )
    expect(multi.columns?.map(c => c.key)).toEqual(['revenue', 'paid_revenue', 'count', 'aov'])
    expect(multi.tableRows?.find(r => r.label === 'US')).toEqual({
      label: 'US',
      revenue: 35000,
      paid_revenue: 30000,
      count: 3,
      aov: 15000,
    })

    // 2D Pivot table: country x plan
    const pivotRes = await compiler.run(
      {
        model: 'orders',
        measure: 'revenue',
        dimension: { key: 'country' },
        secondaryDimension: { key: 'plan' },
        from: '2026-01-01',
        to: '2026-12-31',
      },
      'UTC',
      { scope: { team_id: 10 } },
    )
    expect(pivotRes.pivot?.rows).toContain('US')
    expect(pivotRes.pivot?.columns).toEqual(['free', 'hobby', 'pro'])
    expect(pivotRes.pivot?.cells.US?.pro).toBe(30000)
    expect(pivotRes.pivot?.cells.US?.hobby).toBe(5000)
    expect(pivotRes.pivot?.rowTotals.US).toBe(35000)
    expect(pivotRes.pivot?.grandTotal).toBe(57000)

    // Top-2 + Other bucketing
    const top2 = await compiler.run(
      {
        model: 'orders',
        measure: 'revenue',
        dimension: { key: 'country' },
        limit: 2,
        otherBucket: true,
        from: '2026-01-01',
        to: '2026-12-31',
      },
      'UTC',
      { scope: { team_id: 10 } },
    )
    expect(top2.series.map(s => [s.key, s.total])).toEqual([
      ['US', 35000],
      ['DE', 15000],
      ['Other', 7000],
    ])
    expect(top2.total).toBe(57000)

    // Cumulative & rollingWindow
    const cum = await compiler.run(
      {
        model: 'orders',
        measure: 'revenue',
        time: { key: 'created_at' },
        grain: 'day',
        from: '2026-01-05',
        to: '2026-01-07',
        cumulative: true,
      },
      'UTC',
      { scope: { team_id: 10 } },
    )
    expect(cum.series[0]?.points.map(p => p.value)).toEqual([10000, 30000, 35000])

    const rolling = await compiler.run(
      {
        model: 'orders',
        measure: 'revenue',
        time: { key: 'created_at' },
        grain: 'day',
        from: '2026-01-05',
        to: '2026-01-07',
        rollingWindow: 2,
      },
      'UTC',
      { scope: { team_id: 10 } },
    )
    expect(rolling.series[0]?.points.map(p => p.value)).toEqual([10000, 15000, 12500])
  })

  it('supports YoY comparison with aligned prior-period overlay series, tenant scope, reportFilters, and safe drill-through', async () => {
    const { queryable } = makeFixtureDb()
    const registry = makeRegistry()
    const compiler = new Compiler(registry, queryable, 'sqlite')

    // YoY comparison: 2026-01-05 (10000) vs 2025-01-05 (12000)
    const yoy = await compiler.run(
      {
        model: 'orders',
        measure: 'revenue',
        time: { key: 'created_at' },
        grain: 'day',
        from: '2026-01-05',
        to: '2026-01-05',
        compare: 'yoy',
      },
      'UTC',
      { viewer: { teamId: 10 } },
    )
    expect(yoy.total).toBe(10000)
    expect(yoy.comparison?.mode).toBe('yoy')
    expect(yoy.comparison?.previousTotal).toBe(12000)
    expect(yoy.comparison?.change).toBeCloseTo(-2000 / 12000, 6)
    expect(yoy.comparison?.series?.[0]?.points[0]?.value).toBe(12000)

    // Dashboard-level reportFilters fan-out (ignores unknown keys on this model)
    const filtered = await compiler.run(
      { model: 'orders', measure: 'revenue', from: '2026-01-01', to: '2026-12-31' },
      'UTC',
      { viewer: { teamId: 10 }, reportFilters: { country: ['US', 'DE'], nonexistent_col: 'ignored' } },
    )
    expect(filtered.total).toBe(50000)

    // Allowlisted drill-through NEVER returns password_hash and enforces tenant scope
    const drill = await compiler.drillThrough(
      { model: 'orders', measure: 'revenue', dimension: { key: 'country' }, from: '2026-01-01', to: '2026-12-31' },
      { viewer: { teamId: 10 }, dimensionValue: 'US', limit: 10 },
    )
    expect(drill.columns).toEqual(['id', 'country', 'plan', 'status', 'total_cents', 'created_at'])
    expect(drill.columns).not.toContain('password_hash')
    expect(drill.total).toBe(3)
    expect(drill.rows.every(r => r.country === 'US' && !('password_hash' in r))).toBe(true)
  })

  it('resolves relative date presets deterministically in timezone', () => {
    const now = new Date('2026-05-15T12:00:00Z')
    expect(resolveDatePreset('7d', 'UTC', now)).toEqual({ from: '2026-05-09', to: '2026-05-15' })
    expect(resolveDatePreset('mtd', 'UTC', now)).toEqual({ from: '2026-05-01', to: '2026-05-15' })
    expect(resolveDatePreset('qtd', 'UTC', now)).toEqual({ from: '2026-04-01', to: '2026-05-15' })
    expect(resolveDatePreset('ytd', 'UTC', now)).toEqual({ from: '2026-01-01', to: '2026-05-15' })
    expect(resolveDatePreset('last_month', 'UTC', now)).toEqual({ from: '2026-04-01', to: '2026-04-30' })
    expect(resolveDatePreset('last_quarter', 'UTC', now)).toEqual({ from: '2026-01-01', to: '2026-03-31' })
    expect(resolveDatePreset('last_year', 'UTC', now)).toEqual({ from: '2025-01-01', to: '2025-12-31' })
  })

  it('supports query caching, fresh bypass, read replica routing, shares, schedules/alerts, revisions, AI planner, and schema check', async () => {
    const { queryable } = makeFixtureDb()
    const registry = makeRegistry()

    // Read replica routing + query cache
    let replicaCalls = 0
    const replicaDb: Db = {
      async unsafe(sql, vals) {
        replicaCalls++
        return queryable.unsafe(sql, vals)
      },
    }
    const primaryUnused: Db = {
      async unsafe() {
        throw new Error('Primary DB should not be called when replicaDb is configured')
      },
    }
    const compiler = new Compiler(registry, primaryUnused, 'sqlite', replicaDb)
    const cache = new MemoryCacheStore()
    const runner = new Runner(compiler, { cache, cacheTtlMs: 60_000 })

    const blocks: StoredBlock[] = [
      {
        id: 1,
        kind: 'big_number',
        title: 'Revenue',
        goal: { value: 60000, label: 'Target' },
        query: { model: 'orders', measure: 'revenue', from: '2026-01-01', to: '2026-12-31' },
      },
    ]

    const first = await runner.report(blocks, 'UTC', undefined, { scope: { team_id: 10 } })
    expect(first[0]?.total).toBe(57000)
    expect(first[0]?.cachedAt).toBeTruthy()
    expect(replicaCalls).toBe(1)

    // Second call hits cache (zero DB calls)
    const second = await runner.report(blocks, 'UTC', undefined, { scope: { team_id: 10 } })
    expect(second[0]?.total).toBe(57000)
    expect(replicaCalls).toBe(1)

    // `fresh: true` bypasses cache
    await runner.report(blocks, 'UTC', undefined, { scope: { team_id: 10 }, fresh: true })
    expect(replicaCalls).toBe(2)

    // Shares with locked tenant scope + Revisions via HTTP handlers & routes
    const shareService = new ShareService(new MemoryShareStore())
    const revisionService = new RevisionService(new MemoryRevisionStore())
    let storedBlocks: StoredBlock[] = [...blocks]
    const store: ReportStore = {
      list: async () => [{ id: 1, name: 'Executive', slug: 'exec' }],
      find: async slug => (slug === 'exec' ? { id: 1, name: 'Executive', slug: 'exec' } : null),
      blocks: async () => storedBlocks,
      saveLayout: async () => {},
      addBlock: async (_id, kind) => ({ id: 2, kind: kind as StoredBlock['kind'] }),
      saveBlock: async () => {},
      removeBlock: async () => {},
      publish: async () => {},
      restoreBlocks: async (_id, restored) => { storedBlocks = restored },
    }
    const handlers = createHandlers(store, runner, registry, 'UTC', { shares: shareService, revisions: revisionService })
    const routes = new Map(reportRoutes(handlers).map(r => [r.name, r]))

    const created = await handlers.createShare('exec', { label: 'Team 10 Embed', scope: { team_id: 10 }, expiresInSeconds: 3600 })
    const shared = await routes.get('reportshq.shared')!.handle({ params: { token: created.token } }) as { blocks: any[] }
    expect(shared.blocks[0]?.total).toBe(57000)
    await handlers.revokeShare(created.share.id)
    await expect(handlers.showShared(created.token)).rejects.toThrow(/invalid or has expired/)

    // Publish snapshots revision; modify; restore revision
    const pub = await handlers.publish('exec')
    expect(pub.revision?.version).toBe(1)
    storedBlocks = []
    await handlers.restoreRevision('exec', pub.revision!.id)
    expect(storedBlocks).toHaveLength(1)

    // Schedules + Threshold alerts
    const scheduleStore = new MemoryScheduleStore([{
      id: 1,
      reportId: 1,
      reportSlug: 'exec',
      reportName: 'Executive',
      cadence: 'daily',
      timezone: 'UTC',
      recipients: ['ops@example.com'],
      format: 'xlsx',
      alerts: [{ blockId: 1, op: 'lt', threshold: 60000, label: 'Revenue below target' }],
      onlyOnAlert: true,
      scope: { team_id: 10 },
      enabled: true,
      nextRunAt: '2026-01-01T00:00:00Z',
    }])
    const deliveries: any[] = []
    const schedRunner = new ScheduleRunner(
      scheduleStore,
      runner,
      async () => storedBlocks,
      async (payload) => { deliveries.push(payload) },
      () => new Date('2026-05-01T09:00:00Z'),
    )
    const runOut = await schedRunner.runDue()
    expect(runOut[0]?.delivered).toBe(true)
    expect(deliveries).toHaveLength(1)
    expect(deliveries[0].attachment.base64.length).toBeGreaterThan(20)
    expect(evaluateAlerts(first, [{ blockId: 1, op: 'gt', threshold: 100000 }])[0]?.triggered).toBe(false)

    // Safe AI semantic query planner
    const prompt = describeRegistryForPrompt(registry)
    expect(prompt).toContain('paid_revenue')
    expect(prompt).not.toContain('password_hash')

    const validAi = parseAndValidateAiQuery(
      '```json\n{"kind":"pivot","title":"Revenue by country & plan","query":{"model":"orders","measure":"paid_revenue","dimension":{"key":"country"},"secondaryDimension":{"key":"plan"}}}\n```',
      registry,
      compiler,
    )
    expect(validAi.kind).toBe('pivot')
    expect(validAi.query.secondaryDimension?.key).toBe('plan')

    expect(() => parseAndValidateAiQuery(
      '{"kind":"bar","query":{"model":"orders","measure":"revenue","dimension":{"key":"password_hash"}}}',
      registry,
      compiler,
    )).toThrow(SemanticError)

    // Schema drift CI validator
    const goodCheck = await checkReports({
      registry,
      compiler,
      reports: [{ slug: 'exec', blocks: storedBlocks }],
      db: queryable,
      dialect: 'sqlite',
    })
    expect(goodCheck.ok).toBe(true)

    const badRegistry = new Registry({
      ghost: {
        table: 'nonexistent_table',
        measures: { count: { aggregate: 'count' } },
        dimensions: {},
        time: {},
      },
    })
    const badCheck = await checkReports({
      registry: badRegistry,
      compiler: new Compiler(badRegistry, queryable, 'sqlite'),
      reports: [{ slug: 'broken', blocks: [{ kind: 'bar', title: 'Bad', query: { model: 'ghost', measure: 'missing' } }] }],
      db: queryable,
      dialect: 'sqlite',
    })
    expect(badCheck.ok).toBe(false)
    expect(badCheck.issues.length).toBeGreaterThanOrEqual(2)

    // Element HTML renders new kinds cleanly
    expect(elementHtml({ ...first[0]!, kind: 'pivot' })).toContain('<stacks-pivot-table')
    expect(elementHtml({ ...first[0]!, kind: 'combo' })).toContain('<stacks-combo-chart')
    expect(elementHtml({ ...first[0]!, kind: 'bar_stacked' })).toContain('variant="stacked"')
    expect(elementHtml({ ...first[0]!, kind: 'area_stacked' })).toContain('variant="area_stacked"')
  })

  it('keeps the entire @reportshq/stacks source free of outbound network calls', () => {
    const srcDir = join(import.meta.dir, '../src')
    const walk = (dir: string): string[] => {
      const out: string[] = []
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name)
        if (entry.isDirectory())
          out.push(...walk(full))
        else if (entry.name.endsWith('.ts'))
          out.push(full)
      }
      return out
    }
    for (const file of walk(srcDir)) {
      const src = readFileSync(file, 'utf8')
      for (const forbidden of ['fetch(', 'XMLHttpRequest', 'WebSocket', 'Bun.connect'])
        expect(src).not.toContain(forbidden)
    }
  })
})
