export { readBody, readStrictJsonBody } from '../../Support/http'

export function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extraHeaders },
  })
}

export function tooMany(retryAfter: number, message = 'rate limited'): Response {
  return json({ error: message }, 429, { 'Retry-After': String(retryAfter) })
}
