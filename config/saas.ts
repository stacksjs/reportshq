import type { SaasConfig } from '@stacksjs/types'

/**
 * Payment and SaaS plan definitions live in `app/Billing/limits.ts`.
 * Checkout is not yet wired in this application.
 */
export default {
  plans: [],
  webhook: {
    endpoint: '',
    secret: '',
  },
  currencies: ['usd'],
  coupons: [],
  products: [],
} satisfies SaasConfig
