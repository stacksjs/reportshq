import type { FilesystemsConfig } from '@stacksjs/types'
import process from 'node:process'
import { env } from '@stacksjs/env'
import { storagePath } from '@stacksjs/path'

/**
 * **Filesystem Configuration**
 *
 * This configuration defines all of your filesystem/storage options. Because Stacks is fully-typed,
 * you may hover any of the options below and the definitions will be provided. In case
 * you have any questions, feel free to reach out via Discord or GitHub Discussions.
 *
 * @see https://stacksjs.com/docs/filesystems
 */
export default {
  /**
   * Storage driver to use
   *
   * Options: 'local', 'bun', 's3', 'memory'
   * - 'local': Node.js fs-based storage (compatible, slower)
   * - 'bun': Bun-native storage (fastest, recommended when using Bun)
   * - 's3': AWS S3 or S3-compatible storage
   * - 'memory': In-memory storage (for testing)
   */
  driver: (env.STORAGE_DRIVER || env.FILESYSTEM_DISK || 'bun') as any,

  /**
   * Root directory for local/bun drivers. Scoped under `storage/app` so
   * relative storage operations never land in the repository root.
   */
  root: env.STORAGE_ROOT || process.env.FILESYSTEM_LOCAL_ROOT || storagePath('app'),

  /**
   * S3 Configuration (when driver is 's3')
   */
  s3: {
    bucket: env.AWS_S3_BUCKET || env.AWS_BUCKET || '',
    region: env.AWS_REGION || env.AWS_DEFAULT_REGION || 'us-east-1',
    prefix: env.AWS_S3_PREFIX || '',
    credentials: env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY
      ? {
          accessKeyId: env.AWS_ACCESS_KEY_ID,
          secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
        }
      : undefined,
    // S3-compatible endpoint (e.g. Hetzner Object Storage: https://<location>.your-objectstorage.com).
    // Unset for AWS S3. Drives the off-box DB backup upload (buddy db:backup --destination s3://...).
    endpoint: env.AWS_ENDPOINT || undefined,
    usePathStyleEndpoint: env.AWS_USE_PATH_STYLE_ENDPOINT,
  },

  /**
   * Public URL configuration
   */
  publicUrl: {
    domain: env.STORAGE_PUBLIC_URL || env.APP_URL || 'http://localhost',
  },

  /**
   * Default file visibility
   *
   * @default 'private'
   */
  defaultVisibility: 'private',
} satisfies FilesystemsConfig
