import { route } from '@stacksjs/router'

/**
 * Signing in, signing up, signing out, two-factor enrollment, and password reset.
 * Mounted under `/api/auth` in `app/Routes.ts`.
 */
route.post('/register', 'Actions/Auth/RegisterAction').middleware('honeypot').skipCsrf().rateLimit(10, 'minute')
route.post('/login', 'Actions/Auth/LoginAction').skipCsrf()
route.post('/verify-two-factor-login', 'Actions/Auth/VerifyTwoFactorLoginAction').skipCsrf()
route.post('/logout', 'Actions/Auth/LogoutAction').skipCsrf()
route.post('/generate-two-factor-secret', 'Actions/Auth/GenerateTwoFactorSecretAction').middleware('auth').skipCsrf().rateLimit(10, 'minute')
route.post('/enable-two-factor', 'Actions/Auth/EnableTwoFactorAction').middleware('auth').skipCsrf().rateLimit(10, 'minute')
route.post('/disable-two-factor', 'Actions/Auth/DisableTwoFactorAction').middleware('auth').skipCsrf().rateLimit(10, 'minute')
route.post('/forgot', 'Actions/Auth/ForgotPasswordAction').skipCsrf()
route.post('/reset', 'Actions/Auth/ResetPasswordAction').skipCsrf()
