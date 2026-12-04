/**
 * The client half of the framework's `honeypot` middleware, for the signup page.
 *
 * A local copy of `createHoneypot()` from the framework's
 * `functions/honeypot`, because app code cannot import from
 * `storage/framework/defaults` (a dev-machine symlink that CI and deploy builds
 * don't have) and the stx typecheck can't resolve `@stacksjs/defaults/...`.
 *
 * The form creates one when it renders, feeds it whatever lands in its
 * off-screen input, and spreads `fields()` into the JSON it posts. `_hp` is what
 * a bot typed into the input nobody can see and `_renderedMs` is how long the
 * form was open; the route's `honeypot` middleware refuses a filled trap (422)
 * and a form sent in under three seconds (429).
 */
export interface HoneypotFields {
  /** The hidden input's value. Empty for a person. */
  _hp: string
  /** Milliseconds between creating the honeypot and reading these fields. */
  _renderedMs: number
}

export interface HoneypotTrap {
  /** Record the hidden input's value. */
  set: (value: unknown) => void
  /** The two fields to send with the submission. */
  fields: () => HoneypotFields
}

export function createHoneypot(now: () => number = Date.now): HoneypotTrap {
  const openedAt = now()
  let value = ''
  return {
    set(next) {
      value = typeof next === 'string' ? next : ''
    },
    fields() {
      return { _hp: value, _renderedMs: Math.max(0, now() - openedAt) }
    },
  }
}
