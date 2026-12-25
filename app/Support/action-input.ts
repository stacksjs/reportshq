import type { ActionValidations } from '@stacksjs/actions'
import { validateActionPayload } from '@stacksjs/router/action-validation'

export type CheckedInput<T> =
  | { ok: true, value: T }
  | { ok: false, field: string, message: string }

/**
 * Run `app/Validators/*` over input an action has already read, from inside
 * `handle()`.
 *
 * Declaring `validations` on the action would run them before `handle()`,
 * which changes two things callers rely on: a caller who is not allowed to
 * act at all would get a 422 instead of their 401 or 403, and the refusal
 * body would become the framework's generic one. Checking here keeps each
 * action's order of checks and its own error shape, while the rules
 * themselves live in one place.
 *
 * Fields are checked in the order `validations` lists them and the first
 * failure is reported, matching the one-error-at-a-time answers the actions
 * gave before. On success, `value` holds the transformed values (an email
 * trimmed and lowercased, an id as a number). A validator that throws (a
 * database outage, say) propagates, so the router answers 500, never 422.
 */
export async function checkInput<T extends Record<string, unknown>>(
  data: Record<string, unknown>,
  validations: ActionValidations,
): Promise<CheckedInput<T>> {
  const result = await validateActionPayload(data, validations)
  if (result.valid)
    return { ok: true, value: result.validated as T }

  for (const field of Object.keys(validations)) {
    const message = result.errors[field]?.[0]
    if (message)
      return { ok: false, field, message }
  }

  const [field, messages] = Object.entries(result.errors)[0] ?? ['input', []]
  return { ok: false, field, message: messages[0] ?? 'Invalid input.' }
}
