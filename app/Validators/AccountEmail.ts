import { defineValidator } from '@stacksjs/validation'

/**
 * The address a signed-out caller says their account uses: trimmed and
 * lowercased, and at least shaped like an address. Deliberately loose: the
 * caller is never told whether it matched, so anything with an @ is looked up.
 */
export default defineValidator<string>({
  name: 'AccountEmail',
  message: 'Enter the email address on your account.',
  runWhenEmpty: true,
  transform: value => String(value ?? '').trim().toLowerCase(),
  validate: email => email.includes('@') || 'Enter the email address on your account.',
})
