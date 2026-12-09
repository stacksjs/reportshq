import { describe, expect, test } from 'bun:test'
import { answerMessage } from '../../resources/functions/auth-answer'

/**
 * What the sign-in and sign-up pages say when the server refuses.
 *
 * The bodies below are the framework's own, as its actions answer over this
 * app's routes (tests/feature/auth.test.ts posts the requests).
 */
describe('the sentence shown for a refused sign-in or sign-up', () => {
  test('is the action\'s own message when it gave one', () => {
    expect(answerMessage({ message: 'Incorrect email or password' }, 'fallback')).toBe('Incorrect email or password')
    expect(answerMessage({ message: 'Use at least 10 characters.' }, 'fallback')).toBe('Use at least 10 characters.')
  })

  test('is the first validation sentence, not "Validation failed"', () => {
    const refused = { message: 'Validation failed', errors: { email: ['Email must be a valid email address.'], password: ['Password is required.'] } }
    expect(answerMessage(refused, 'fallback')).toBe('Email must be a valid email address.')
  })

  test('is the page\'s own sentence when the answer carried none', () => {
    for (const answer of [undefined, null, {}, { message: '' }, { message: '  ' }, { errors: {} }, { errors: { email: [] } }, { errors: { email: undefined } }])
      expect(answerMessage(answer, 'Could not sign you in.')).toBe('Could not sign you in.')
  })
})
