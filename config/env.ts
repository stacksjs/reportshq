import type { EnvConfig } from '@stacksjs/env'
import { schema } from '@stacksjs/validation'

/**
 * **Env Configuration & Validations**
 *
 * This configuration defines all of your Env validations. Because Stacks is fully-typed, you
 * may hover any of the options below and the definitions will be provided. In case you
 * have any questions, feel free to reach out via Discord or GitHub Discussions.
 */
export default {
  APP_NAME: {
    validation: schema.string(),
    default: 'ReportsHQ',
  },

  APP_ENV: {
    validation: schema.enum(['local', 'development', 'dev', 'staging', 'stage', 'production', 'prod', 'test', 'testing']),
    default: 'local',
  },

  APP_URL: {
    validation: schema.string(),
    default: '',
  },

  APP_DOMAIN: {
    validation: schema.string(),
    default: '',
  },

  APP_KEY: {
    validation: schema.string(),
    default: '',
  },

  HQ_CONNECT_SECRET: {
    validation: schema.string(),
    default: '',
  },

  REPORTSHQ_LICENSE: {
    validation: schema.string(),
    default: '',
  },

  REPORTSHQ_STAFF_EMAILS: {
    validation: schema.string(),
    default: '',
  },

  PORT: {
    validation: schema.number(),
    default: 3000,
  },

  PORT_BACKEND: {
    validation: schema.number(),
    default: 3001,
  },

  PORT_ADMIN: {
    validation: schema.number(),
    default: 3002,
  },

  PORT_LIBRARY: {
    validation: schema.number(),
    default: 3003,
  },

  PORT_DESKTOP: {
    validation: schema.number(),
    default: 3004,
  },

  PORT_EMAIL: {
    validation: schema.number(),
    default: 3005,
  },
  PORT_DOCS: {
    validation: schema.number(),
    default: 3006,
  },

  PORT_INSPECT: {
    validation: schema.number(),
    default: 3007,
  },

  PORT_API: {
    validation: schema.number(),
    default: 3008,
  },

  PORT_SYSTEM_TRAY: {
    validation: schema.number(),
    default: 3009,
  },

  APP_MAINTENANCE: {
    validation: schema.boolean(),
    default: false,
  },

  APP_MAINTENANCE_SECRET: {
    validation: schema.string(),
    default: '',
  },

  APP_COMING_SOON: {
    validation: schema.boolean(),
    default: false,
  },

  APP_COMING_SOON_SECRET: {
    validation: schema.string(),
    default: '',
  },

  DEBUG: {
    validation: schema.boolean(),
    default: false,
  },

  API_PREFIX: {
    validation: schema.string(),
    default: '/api',
  },

  DOCS_PREFIX: {
    validation: schema.string(),
    default: '/docs',
  },

  DB_CONNECTION: {
    validation: schema.enum(['mysql', 'sqlite', 'postgres', 'singlestore', 'vitess']),
    default: 'sqlite',
  },

  DB_VITESS_SHARDED: {
    validation: schema.boolean(),
    default: true,
  },

  DB_HOST: {
    validation: schema.string(),
    default: '127.0.0.1',
  },

  // 0 lets config/database.ts pick each dialect's standard default port.
  DB_PORT: {
    validation: schema.number(),
    default: 0,
  },

  DB_DATABASE: {
    validation: schema.string(),
    default: 'stacks',
  },

  DB_DATABASE_PATH: {
    validation: schema.string(),
    default: 'database/stacks.sqlite',
  },

  DB_USERNAME: {
    validation: schema.string(),
    default: '',
  },

  DB_PASSWORD: {
    validation: schema.string(),
    default: '',
  },

  DB_POOL_MAX: {
    validation: schema.number(),
    default: 10,
  },

  DB_POOL_IDLE_TIMEOUT_MS: {
    validation: schema.number(),
    default: 30_000,
  },

  DB_POOL_ACQUIRE_TIMEOUT_MS: {
    validation: schema.number(),
    default: 10_000,
  },

  /** Comma-separated read replica hostnames, e.g. `replica-a,replica-b`. */
  DB_READ_HOSTS: {
    validation: schema.string(),
    default: '',
  },

  /**
   * Send every read to a replica without the caller asking. Off by default:
   * replication is asynchronous, so this trades read-after-write correctness
   * for primary load. See `config/database.ts` -> `reads.autoRoute`.
   */
  DB_READ_AUTO_ROUTE: {
    validation: schema.boolean(),
    default: false,
  },

  AWS_ACCOUNT_ID: {
    validation: schema.string(),
    default: '',
  },

  AWS_ACCESS_KEY_ID: {
    validation: schema.string(),
    default: '',
  },

  AWS_SECRET_ACCESS_KEY: {
    validation: schema.string(),
    default: '',
  },

  AWS_DEFAULT_REGION: {
    validation: schema.string(),
    default: '',
  },

  AWS_DEFAULT_PASSWORD: {
    validation: schema.string(),
    default: '',
  },

  MAIL_MAILER: {
    validation: schema.enum(['ses', 'sendgrid', 'mailgun', 'mailtrap', 'smtp', 'log', 'capture']),
    default: 'log',
  },

  MAIL_HOST: {
    validation: schema.string(),
    default: '',
  },

  MAIL_PORT: {
    validation: schema.number(),
    default: 587,
  },

  MAIL_USERNAME: {
    validation: schema.string(),
    default: '',
  },

  MAIL_PASSWORD: {
    validation: schema.string(),
    default: '',
  },

  MAIL_FROM_ADDRESS: {
    validation: schema.string(),
    default: '',
  },

  CACHE_DRIVER: {
    validation: schema.enum(['memory', 'redis', 'singlestore']),
    default: 'memory',
  },

  CACHE_PREFIX: {
    validation: schema.string(),
    default: 'reportshq',
  },

  QUEUE_DRIVER: {
    validation: schema.enum(['sync', 'database', 'redis', 'sqs', 'memory']),
    default: 'sync',
  },

  QUEUE_PREFIX: {
    validation: schema.string(),
    default: 'reportshq:queue',
  },

  REDIS_URL: {
    validation: schema.string(),
    default: '',
  },

  REDIS_HOST: {
    validation: schema.string(),
    default: '127.0.0.1',
  },

  REDIS_PORT: {
    validation: schema.number(),
    default: 6379,
  },

  REDIS_USERNAME: {
    validation: schema.string(),
    default: '',
  },

  REDIS_PASSWORD: {
    validation: schema.string(),
    default: '',
  },

  REDIS_DB: {
    validation: schema.number(),
    default: 0,
  },

  REDIS_TLS: {
    validation: schema.boolean(),
    default: false,
  },

  SEARCH_ENGINE_DRIVER: {
    validation: schema.enum(['meilisearch', 'algolia', 'typesense', 'opensearch']),
    default: 'meilisearch',
  },

  STRIPE_SECRET_KEY: {
    validation: schema.string(),
    default: '',
  },

  STRIPE_PUBLISHABLE_KEY: {
    validation: schema.string(),
    default: '',
  },

  MEILISEARCH_HOST: {
    validation: schema.string(),
    default: '',
  },

  MEILISEARCH_KEY: {
    validation: schema.string(),
    default: '',
  },

  FRONTEND_APP_ENV: {
    validation: schema.enum(['development', 'staging', 'production']),
    default: 'development',
  },

  FRONTEND_APP_URL: {
    validation: schema.string(),
    default: '',
  },

  // Streams this app's logs to loghq. Empty disables the client rather than
  // failing: it reports "no ingest key, client disabled" and every log.* call
  // carries on writing to the console and the log file as before.
  LOGHQ_KEY: {
    validation: schema.string(),
    default: '',
  },

  // Override only to point at a loghq other than the hosted one, e.g. a local
  // dev server. Empty means the SDK's own default host.
  LOGHQ_HOST: {
    validation: schema.string(),
    default: '',
  },
} satisfies EnvConfig
