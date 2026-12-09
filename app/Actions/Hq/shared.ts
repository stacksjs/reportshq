import type { EnhancedRequest } from '@stacksjs/bun-router'

export function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extraHeaders },
  })
}

export async function readBody(request: EnhancedRequest): Promise<Record<string, unknown>> {
  const parsed = (request as { jsonBody?: unknown }).jsonBody
  if (parsed && typeof parsed === 'object')
    return parsed as Record<string, unknown>
  try {
    const raw = await request.text()
    const read = raw ? JSON.parse(raw) : {}
    return read && typeof read === 'object' ? read as Record<string, unknown> : {}
  }
  catch {
    return {}
  }
}

export function tooMany(retryAfter: number, message = 'rate limited'): Response {
  return json({ error: message }, 429, { 'Retry-After': String(retryAfter) })
}
