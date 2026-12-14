import { describe, expect, test } from 'bun:test'
import { renderHttpError } from '@stacksjs/error-handling'

describe('branded production errors', () => {
  for (const status of [403, 404, 500, 503]) {
    test(`preserves HTTP ${status} without exposing internal details`, async () => {
      const response = await renderHttpError(
        new Error('PRIVATE_ERROR_SENTINEL /srv/database/connection.ts'),
        new Request('https://example.test/missing'),
        { status, isDevelopment: false },
      )
      const html = await response.text()
      expect(response.status).toBe(status)
      expect(response.headers.get('Content-Type')).toContain('text/html')
      expect(html).toContain('hq-error-page')
      expect(html).toContain('ReportsHQ')
      expect(html).toContain('noindex, nofollow')
      expect(html).not.toContain('PRIVATE_ERROR_SENTINEL')
      expect(html).not.toContain('/srv/database')
      expect(html).not.toMatch(/\{\{\s*(status|title|message|appName)\s*\}\}/)
    })
  }
})
