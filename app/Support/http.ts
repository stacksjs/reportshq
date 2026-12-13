import type { EnhancedRequest } from '@stacksjs/bun-router'

export type StrictBodyResult
  = | { ok: true, body: Record<string, unknown> }
    | { ok: false, message: string }

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Parse a JSON object request body, distinguishing malformed JSON or
 * non-object JSON (arrays, primitives) from an empty body.
 */
export async function readStrictJsonBody(request: EnhancedRequest): Promise<StrictBodyResult> {
  const preParsed = (request as { jsonBody?: unknown }).jsonBody
  if (preParsed !== undefined) {
    if (isPlainObject(preParsed))
      return { ok: true, body: preParsed }
    return { ok: false, message: 'Request body must be a JSON object.' }
  }

  let raw = ''
  try {
    raw = typeof request.text === 'function' ? await request.text() : ''
  }
  catch {
    return { ok: false, message: 'Could not read request body.' }
  }

  const trimmed = raw.trim()
  if (!trimmed)
    return { ok: true, body: {} }

  try {
    const parsed: unknown = JSON.parse(trimmed)
    if (!isPlainObject(parsed))
      return { ok: false, message: 'Request body must be a JSON object.' }
    return { ok: true, body: parsed }
  }
  catch {
    return { ok: false, message: 'Request body is not valid JSON.' }
  }
}

/**
 * Parse a JSON or HTML form object request body (supporting progressive
 * enhancement `<form method="post">` fallbacks), returning `{}` when the body
 * is empty, malformed, or not an object.
 */
export async function readBody(request: EnhancedRequest): Promise<Record<string, unknown>> {
  const contentType = String(request.headers?.get?.('content-type') ?? '').toLowerCase()
  const formBody = (request as { formBody?: unknown }).formBody
  if ((contentType.includes('application/x-www-form-urlencoded') || contentType.includes('multipart/form-data')) && isPlainObject(formBody))
    return formBody

  if (contentType.includes('application/x-www-form-urlencoded') && typeof request.text === 'function') {
    try {
      const raw = await request.text()
      if (raw.trim())
        return Object.fromEntries(new URLSearchParams(raw))
    }
    catch {
      return {}
    }
  }

  const result = await readStrictJsonBody(request)
  if (result.ok)
    return result.body
  return isPlainObject(formBody) ? formBody : {}
}
