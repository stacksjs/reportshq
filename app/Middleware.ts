export interface Middleware {
  [key: string]: string
}

/**
 * The application's middleware aliases.
 *
 * Aliases may be used instead of class names to conveniently assign middleware to routes and groups.
 */
export default {
  'maintenance': 'Maintenance',
  'cors': 'Cors',
  'auth': 'Auth',
  'guest': 'Guest',
  'api': 'Api',
  'team': 'Team',
  'logger': 'Logger',
  'abilities': 'Abilities',
  'can': 'Can',
  'throttle': 'Throttle',
  'env': 'Env',
  'env:local': 'EnvLocal',
  'env:development': 'EnvDevelopment',
  'env:dev': 'EnvDevelopment',
  'env:staging': 'EnvStaging',
  'env:production': 'EnvProduction',
  'env:prod': 'EnvProduction',
  'role': 'Role',
  'permission': 'Permission',
  'verified': 'EnsureEmailIsVerified',
  'csrf': 'Csrf',
  'same-origin': 'SameOrigin',
  'compress': 'Compress',
  // Hidden-field trap and time-on-form checks for public forms
  // (storage/framework/defaults/app/Middleware/Honeypot.ts). On POST /api/auth/register.
  'honeypot': 'Honeypot',
  // This app's own rules in front of the framework's sign-in actions
  // (routes/auth.ts): the ten-character password floor on register, and the
  // brute-force windows on login.
  'signup-guard': 'SignupGuard',
  'signin-limits': 'SigninLimits',
  'reports-access': 'ReportsAccess',
  // Add more middleware aliases here
  // Note: Use ! prefix for negation (e.g., '!auth', '!env:development')
} satisfies Middleware
