import { route } from '@stacksjs/router'

/**
 * Signing in, signing up, signing out, two-factor enrollment, and password reset.
 * Mounted under `/api/auth` in `app/Routes.ts`.
 *
 * Register, login, the two-factor step and logout are the framework's own
 * actions: nothing under app/Actions/Auth carries those names, so each string
 * resolves to the default in @stacksjs/defaults. They issue and clear the
 * session cookie that config/auth.ts describes (`browserSession`, `cookie`).
 *
 * What is this app's own rides in front as middleware: `signin-limits` charges
 * the brute-force windows before a password is checked, and `signup-guard`
 * holds a new password to ten characters. `skipCsrf()` stays on every route:
 * the pages send no CSRF token, and the cookie is SameSite=Lax, which is what
 * keeps a cross-site post from riding a session.
 */
route.post('/register', 'Actions/Auth/RegisterAction').middleware('honeypot').middleware('signup-guard').middleware('same-origin').skipCsrf().rateLimit(10, 'minute')
route.post('/login', 'Actions/Auth/LoginAction').middleware('signin-limits').middleware('same-origin').skipCsrf().rateLimit(30, 'minute')
route.post('/verify-two-factor-login', 'Actions/Auth/VerifyTwoFactorLoginAction').middleware('same-origin').skipCsrf().rateLimit(10, 'minute')
route.post('/logout', 'Actions/Auth/LogoutAction').skipCsrf().middleware('same-origin').rateLimit(30, 'minute')
route.post('/generate-two-factor-secret', 'Actions/Auth/GenerateTwoFactorSecretAction').middleware('auth').middleware('same-origin').skipCsrf().rateLimit(10, 'minute')
route.post('/enable-two-factor', 'Actions/Auth/EnableTwoFactorAction').middleware('auth').middleware('same-origin').skipCsrf().rateLimit(10, 'minute')
route.post('/disable-two-factor', 'Actions/Auth/DisableTwoFactorAction').middleware('auth').middleware('same-origin').skipCsrf().rateLimit(10, 'minute')
route.post('/forgot', 'Actions/Auth/ForgotPasswordAction').middleware('same-origin').skipCsrf().rateLimit(3, 'minute')
route.post('/reset', 'Actions/Auth/ResetPasswordAction').middleware('same-origin').skipCsrf().rateLimit(5, 'minute')

// The Rex theme picker on the account page posts here (#69). A display
// preference in a cookie, so it needs no session; same-origin stops another
// site from re-theming a visitor.
route.post('/theme', 'Actions/Account/SaveThemeAction').middleware('same-origin').skipCsrf().rateLimit(30, 'minute')
