import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../password-policy'

/**
 * Password length rules shared between signup, password reset, and the User model.
 */
export { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH }

export const PASSWORD_TOO_SHORT_MESSAGE = `Use at least ${PASSWORD_MIN_LENGTH} characters.`
export const PASSWORD_TOO_LONG_MESSAGE = `Use at most ${PASSWORD_MAX_LENGTH} characters.`
