/**
 * How long a new password has to be.
 *
 * Long rather than complex. Character-class rules push people toward
 * Passw0rd! and away from a passphrase, and length is what costs an attacker
 * anything. The framework's floor is eight; this app asks for ten, on both
 * paths that set a password: signing up (app/Middleware/SignupGuard.ts) and
 * resetting (app/Actions/Auth/ResetPasswordAction.ts). The sign-up page says
 * the same number up front.
 *
 * Never applied to signing in: a rule on that path locks out whoever set a
 * password under an older one.
 */
export const PASSWORD_MIN_LENGTH = 10

export const PASSWORD_TOO_SHORT_MESSAGE = `Use at least ${PASSWORD_MIN_LENGTH} characters.`
