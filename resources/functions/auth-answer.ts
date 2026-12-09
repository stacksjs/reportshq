/**
 * The sentence to show when a sign-in or sign-up request was refused.
 *
 * The framework's auth actions answer a refusal in two shapes. One the action
 * decided (`{ message }`: wrong password, a spent two-factor challenge, the
 * app's own ten-character rule). One its validation decided before the action
 * ran: `{ message: 'Validation failed', errors: { email: ['...'] } }`, where
 * the top-level message says nothing a person can act on and the useful
 * sentence is the first one under `errors`.
 *
 * Kept free of imports so a page's client script can use it.
 */
export interface AuthAnswer {
  message?: string
  errors?: Record<string, string[] | undefined>
}

export function answerMessage(answer: AuthAnswer | null | undefined, fallback: string): string {
  for (const messages of Object.values(answer?.errors ?? {})) {
    const first = Array.isArray(messages) ? messages[0] : undefined
    if (typeof first === 'string' && first.trim() !== '')
      return first
  }

  const message = answer?.message
  return typeof message === 'string' && message.trim() !== '' ? message : fallback
}
