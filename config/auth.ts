import type { AuthConfig } from '@stacksjs/types'
import process from 'node:process'
import { env } from '@stacksjs/env'
import { PASSWORD_MIN_LENGTH } from '../app/password-policy'

/**
 * **Authentication Configuration**
 *
 * This configuration defines all of your authentication options. Because Stacks is fully-typed,
 * you may hover any of the options below and the definitions will be provided. In case
 * you have any questions, feel free to reach out via Discord or GitHub Discussions.
 */
export default {
  enabled: true,

  /**
   * The authentication guard to use for your application.
   */
  default: 'api',

  /**
   * The authentication guards available for your application.
   */
  guards: {
    api: {
      driver: 'token',
      provider: 'users',
    },
  },

  /**
   * The authentication providers available for your application.
   */
  providers: {
    users: {
      driver: 'database',
      table: 'users',
    },
  },

  /**
   * The username field used for authentication.
   */
  username: env.AUTH_USERNAME_FIELD || 'email',

  /**
   * The password field used for authentication.
   */
  password: env.AUTH_PASSWORD_FIELD || 'password',

  /**
   * Access-token expiry in milliseconds (default: 7 days).
   *
   * The lifetime of a token issued WITHOUT the browser session policy below:
   * a personal access token, a magic link, anything the framework mints on a
   * path that has no "keep me signed in" choice to read. Browser sign-in
   * (login, register, the two-factor step) takes its lifetime from
   * `browserSession`, which stamps the `oauth_access_tokens.expires_at` row
   * and the cookie's Max-Age from one number. Nothing extends either
   * afterwards (`getUserFromToken` leaves `expires_at` alone, then deletes the
   * row once it passes), so a signed-in person is signed out exactly that long
   * after sign-in regardless of activity.
   */
  tokenExpiry: env.AUTH_TOKEN_EXPIRY || 7 * 24 * 60 * 60 * 1000,

  /**
   * Browser session policy, in milliseconds.
   *
   * The framework's own LoginAction, RegisterAction and
   * VerifyTwoFactorLoginAction issue the session from these two lifetimes:
   * `resolveBrowserSessionPolicy(remember)` picks `rememberedLifetime` when the
   * sign-in form's "Keep me signed in for 30 days" box is checked and
   * `baselineLifetime` otherwise. Registering has no such box, so it lands on
   * the baseline week.
   *
   * `rememberedLifetime` is written out because it DEFAULTS TO
   * `baselineLifetime` when omitted: leaving it out would silently turn the
   * 30 days the checkbox promises into 7, with no error and nothing else
   * failing. tests/unit/browser-session.test.ts fails if that ever regresses.
   */
  browserSession: {
    baselineLifetime: 7 * 24 * 60 * 60 * 1000,
    rememberedLifetime: 30 * 24 * 60 * 60 * 1000,

    // No refresh token. This app never handed one to the browser: the cookie
    // is the session, and it ends when its lifetime does. Left at the
    // framework default (true), every sign-in would put a 30 day refresh token
    // in the response body, exchangeable at the /auth/refresh route the
    // defaults bundle mounts, for a session the 7 day baseline was meant to
    // end.
    withRefreshToken: false,

    // Where a plain form post to /api/auth/logout lands: a full-page
    // navigation that was answered with JSON would show the raw body. Only a
    // request that prefers HTML is redirected. account.stx signs out with a
    // fetch, which still gets JSON and moves the page itself.
    logoutRedirect: '/login',
  },

  /**
   * The session cookie's attributes.
   *
   * `secure` is computed here instead of being left to the framework's
   * inference, which reads `config.app.url`: config/app.ts falls back to a
   * `.localhost` host, so an APP_URL that was absent or failed to decrypt
   * would drop Secure from a 7 to 30 day session cookie with nothing to
   * notice. This is the predicate the app's own cookie helper always used:
   * Secure everywhere except a local environment.
   *
   * It reads `process.env`, not the typed `env`, and that is the point. When
   * an encrypted APP_ENV cannot be decrypted, `env.APP_ENV` answers with its
   * default, which is a local name, and the cookie would lose Secure in
   * exactly the broken deployment nobody is watching. `process.env` still
   * holds the undecrypted text there, which is not a local name, so the
   * predicate fails towards Secure.
   */
  cookie: {
    name: 'auth-token',
    path: '/',
    sameSite: 'Lax',
    // Fail closed when APP_ENV is unset or undecrypted; only explicit local/test
    // environments allow a plain-HTTP session cookie.
    secure: !['local', 'development', 'dev', 'test', 'testing']
      .includes(String(process.env.APP_ENV ?? process.env.NODE_ENV ?? '').trim().toLowerCase()),
  },

  /**
   * Align framework password-creation validation with `app/password-policy.ts`.
   */
  passwordPolicy: {
    minLength: PASSWORD_MIN_LENGTH,
  },

  /**
   * Refresh-token expiry in milliseconds (default: 30 days).
   *
   * Unused by browser sign-in, which issues no refresh token (see
   * `browserSession.withRefreshToken`). It bounds the refresh token of any
   * other path that asks for one.
   */
  refreshTokenExpiry: env.AUTH_REFRESH_TOKEN_EXPIRY || 30 * 24 * 60 * 60 * 1000,

  /**
   * The token rotation time in hours (default: 24 hours).
   */
  tokenRotation: env.AUTH_TOKEN_ROTATION || 24,

  /**
   * The token abilities that are granted by default.
   */
  defaultAbilities: ['*'],

  /**
   * The token name used when creating new tokens.
   */
  defaultTokenName: 'auth-token',

  /**
   * Password reset configuration.
   */
  passwordReset: {
    /**
     * Token expiration time in minutes.
     * After this time, the reset link becomes invalid.
     *
     * @default 60
     */
    expire: env.AUTH_PASSWORD_RESET_EXPIRE || 60,

    /**
     * Where the emailed link points.
     *
     * Must match the page that exists, or the reset email sends people to a
     * 404 with a valid token in the URL - the worst version of this failure,
     * because it looks like the token is broken.
     */
    url: '/reset?token={token}&email={email}',

    /**
     * Throttle time in seconds between password reset requests.
     * Users must wait this long before requesting another reset email.
     *
     * @default 60
     */
    throttle: env.AUTH_PASSWORD_RESET_THROTTLE || 60,
  },
} satisfies AuthConfig
