import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { NotFound, ReadOnly } from '@reportshq/stacks'
import { reportRouteAction } from '../../app/Actions/Reports/ReportRouteAction'
import { extractAuditJson } from '../../scripts/check-migrations'
import { extractAuthCookiePair, unresolvedAttributes } from '../../scripts/smoke-deployment'
import { resolveDocTarget } from '../../scripts/validate-docs'

const ROOT = resolve(import.meta.dir, '../..')

describe('compiled chart bundle invariants', () => {
  test('public/reportshq/charts.js registers all 8 chart elements with non-zero defaults and no leaks', () => {
    const bundlePath = resolve(ROOT, 'public/reportshq/charts.js')
    expect(existsSync(bundlePath)).toBe(true)
    const js = readFileSync(bundlePath, 'utf8')

    for (const tag of [
      'stacks-big-number',
      'stacks-line-chart',
      'stacks-bar-chart',
      'stacks-donut-chart',
      'stacks-heatmap-chart',
      'stacks-funnel-chart',
      'stacks-table-chart',
      'stacks-text-block',
    ]) {
      expect(js).toContain(tag)
    }

    // Must never leak site chrome or unresolved icon font classes into the elements bundle.
    expect(js).not.toContain('stacks-wordmark')
    expect(js).not.toMatch(/\bWordmark\b/)
    expect(js).not.toContain('i-hugeicons-')

    // Compiled LineChart / BarChart / DonutChart must keep non-zero default dimensions.
    expect(js).toContain('260')
    expect(js).toContain('220')
  })
})

describe('ReportRouteAction HTTP error mapping & binary downloads', () => {
  test('returns 400 on malformed JSON body', async () => {
    const action = reportRouteAction({
      name: 'reportshq.blocks.create',
      method: 'post',
      path: '/api/reports/{slug}/blocks',
      handle: async () => ({ ok: true }),
    })

    const badReq = new Request('http://localhost/api/reports/accounts/blocks', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not-json',
    })
    const res = await action.handle(badReq as any) as Response
    expect(res.status).toBe(400)
    expect(res.headers.get('cache-control')).toBe('private, no-store')
  })

  test('maps NotFoundError to 404 and ReadOnlyError to 405', async () => {
    const notFoundAction = reportRouteAction({
      name: 'reportshq.show',
      method: 'get',
      path: '/api/reports/{slug}',
      handle: async () => {
        throw new NotFound('Report missing')
      },
    })
    const nfRes = await notFoundAction.handle({ params: { slug: 'missing' } } as any) as Response
    expect(nfRes.status).toBe(404)

    const readOnlyAction = reportRouteAction({
      name: 'reportshq.layout',
      method: 'post',
      path: '/api/reports/{slug}/layout',
      handle: async () => {
        throw new ReadOnly('Read-only store')
      },
    })
    const roReq = new Request('http://localhost/api/reports/accounts/layout', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ blocks: [] }),
    })
    const roRes = await readOnlyAction.handle(roReq as any) as Response
    expect(roRes.status).toBe(405)
  })

  test('streams Uint8Array XLSX downloads with spreadsheet content-type', async () => {
    const zipBytes = new Uint8Array([0x50, 0x4B, 0x03, 0x04, 0x14, 0x00])
    const downloadAction = reportRouteAction({
      name: 'reportshq.download',
      method: 'get',
      path: '/api/reports/{slug}/download/{format}',
      handle: async () => ({
        body: zipBytes,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="accounts.xlsx"',
        },
      }),
    })

    const res = await downloadAction.handle({ params: { slug: 'accounts', format: 'xlsx' } } as any) as Response
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('spreadsheetml.sheet')
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    const out = new Uint8Array(await res.arrayBuffer())
    expect(Array.from(out)).toEqual([0x50, 0x4B, 0x03, 0x04, 0x14, 0x00])
  })
})

describe('scripts/check-migrations.ts extractAuditJson()', () => {
  test('skips leading structured log JSON objects and returns the last valid Audit payload', () => {
    const stdout = [
      '{"level":"info","msg":"booted preload","nested":{"ok":true}}',
      'some plain text notice',
      JSON.stringify({
        supported: true,
        dialect: 'sqlite',
        dir: '/app/database/migrations',
        entries: [{ file: '001_users.sql', status: 'applied' }],
        orphans: [],
        gated: [],
      }),
    ].join('\n')

    const audit = extractAuditJson(stdout)
    expect(audit.supported).toBe(true)
    expect(audit.dialect).toBe('sqlite')
    expect(audit.entries).toHaveLength(1)
  })

  test('rejects JSON objects missing required array fields', () => {
    const malformed = JSON.stringify({ supported: true, dialect: 'sqlite', dir: '/x', entries: [] })
    expect(() => extractAuditJson(malformed)).toThrow(/no valid migration audit payload/)
  })
})

describe('scripts/smoke-deployment.ts helpers', () => {
  test('detects unresolved STX expressions inside HTML attributes and extracts auth cookie pairs', () => {
    const html = '<a class="{{ btnClass }}" href="/ok">Go</a><div data-x="1">Hi</div>'
    expect(unresolvedAttributes(html)).toEqual(['class="{{ btnClass }}"'])
    expect(unresolvedAttributes('<div class="clean">ok</div>')).toEqual([])

    expect(extractAuthCookiePair('auth-token=abc.def.ghi; Path=/; HttpOnly; Secure; SameSite=Lax')).toBe('auth-token=abc.def.ghi')
    expect(extractAuthCookiePair('other=123; Path=/')).toBeNull()
  })
})

describe('scripts/validate-docs.ts resolveDocTarget()', () => {
  const source = resolve(ROOT, 'docs/index.md')

  test('rejects broken /docs/<appRoutePrefix> links instead of falling back to app routes', () => {
    expect(resolveDocTarget(source, '/docs/reports')).toBe('')
    expect(resolveDocTarget(source, '/docs/pricing')).toBe('')
  })

  test('accepts valid docs links and direct non-docs app routes', () => {
    expect(resolveDocTarget(source, '/docs/quickstart')).toBe(resolve(ROOT, 'docs/quickstart.md'))
    expect(resolveDocTarget(source, '/pricing')).toBeNull()
    expect(resolveDocTarget(source, '/reports')).toBeNull()
  })
})
