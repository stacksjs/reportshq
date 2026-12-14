import type { LogTransport } from '@stacksjs/types'
import { loghqTransport, verifyAttached } from '@loghq/stacks'
import { env } from '@stacksjs/env'
import { log } from '@stacksjs/logging'

const LOCAL_ONLY_COMMANDS = [
  'test',
  'typecheck',
  'lint',
  'format',
  'version',
  '--version',
  '-v',
  'help',
  '--help',
  '-h',
]

function shouldSkipShipping(): boolean {
  const nodeEnv = String(process.env.NODE_ENV ?? '').trim().toLowerCase()
  if (nodeEnv === 'test' || nodeEnv === 'testing')
    return true
  // No argv[1] means a REPL or `bun -e`, which has no boot to ship.
  if (!process.argv[1])
    return true
  const firstArg = process.argv[2]
  if (firstArg && LOCAL_ONLY_COMMANDS.some(cmd => firstArg === cmd || firstArg.startsWith(`${cmd}:`)))
    return true
  return false
}

/**
 * Declarative LogHQ transports for `config/logging.ts`.
 *
 * Stacks 0.75.838+ buffers pre-config boot log records and replays them to
 * declared transports after scrubbing, so no preload wrapper is needed.
 *
 * With no `LOGHQ_KEY` the client disables itself on construction and drops
 * everything, so this is safe and silent in local dev and CI. Test and local
 * CLI commands (lint/typecheck/REPL) skip registering the transport entirely.
 */
export function createLoghqTransports(): LogTransport[] {
  if (shouldSkipShipping())
    return []
  return [
    loghqTransport({
      key: text(env.LOGHQ_KEY),
      host: text(env.LOGHQ_HOST),
      environment: env.APP_ENV,
      channel: 'reportshq',
      captureStruct: false,
    }) as unknown as LogTransport,
  ]
}

/**
 * An env value as a string, or `undefined` when it is unset or empty.
 *
 * `@stacksjs/env` at this version types every application-declared key as
 * `string | number | boolean | undefined`: `config/env.ts` constrains the value
 * with `schema.string()` at runtime, but that constraint does not reach the
 * type. Narrowing here rather than asserting it away means `LOGHQ_KEY=0` (a
 * value TypeScript would happily hand over as a number) still arrives as
 * something the client can reject as a bad key, instead of as a type error
 * somebody silences with `as string`.
 *
 * Empty collapses to `undefined` because that is what the SDK reads as "not
 * configured": an empty host would otherwise override its default with nothing.
 */
function text(value: string | number | boolean | undefined): string | undefined {
  if (value === undefined || value === '')
    return undefined
  return String(value)
}

/**
 * Report, once at boot, whether this app's logs are actually reaching loghq.
 *
 * Installing proves nothing. Three states are indistinguishable from the
 * outside and only one of them works:
 *
 *   - nothing attached, because no logger was found to wrap
 *   - attached, but the client is disabled because `LOGHQ_KEY` was empty, which
 *     is exactly what a key that never reached the box looks like
 *   - attached and delivering
 *
 * `verifyAttached()` is the only thing that separates them: it asks the logger
 * what it holds, then asks that client whether it will send.
 *
 * **This never throws.** A boot assertion that can take the app down over
 * telemetry is a worse bug than the one it detects. Logging is a dependency of
 * diagnosis, not of serving traffic.
 *
 * **And it stays quiet unless something is actually wrong.** An unconfigured key
 * is the normal, documented state in local dev and in CI, so outside production
 * it is not news and is logged at debug. A key missing *in production* is the
 * failure this exists to catch, and only there is it an error.
 */
export async function reportLoghqAttachment(): Promise<void> {
  try {
    // Check raw process.env rather than typed `env.APP_ENV` so missing or
    // undecrypted APP_ENV does not collapse to 'local' and silence missing keys.
    const appEnv = String(process.env.APP_ENV ?? env.APP_ENV ?? '').trim().toLowerCase()
    const isProduction = appEnv === 'production' || appEnv === 'prod' || appEnv.startsWith('encrypted:')
    const info = await verifyAttached()
    const where = `seam=${info.seam}${info.via ? ` via=${info.via}` : ''}`

    // Nothing attached at all means `install()` found no logger to wrap, which
    // is a misconfiguration in any environment.
    if (info.seam === 'none') {
      log.error(`loghq: install() ran but nothing attached (${where}). Logs are staying local; check that @stacksjs/logging resolves from this process.`)
      return
    }

    // Another copy of the SDK got to the logger first, so this client is fully
    // configured, holds a queue, and will never receive a line.
    if (info.seam === 'conflict') {
      log.error(`loghq: another copy of @loghq/stacks already owns the logger (${where}). Deduplicate the package so one copy is hoisted for the whole process.`)
      return
    }

    if (!info.live) {
      const why = info.disabledReason ?? 'disabled in config'
      const detail = `loghq: attached but not delivering: ${why} (${where}).`

      if (info.disabledReason === 'auth' && !isProduction) {
        // The documented local default: no key, client disables itself, logs
        // carry on to the console and the file.
        log.debug(`${detail} Expected without LOGHQ_KEY outside production.`)
        return
      }

      log.error(`${detail}${info.disabledReason === 'auth' ? ' LOGHQ_KEY is missing or rejected; on a deployed box that usually means the key never reached the environment.' : ''}`)
      return
    }

    log.debug(`loghq: attached and delivering (${where})`)
  }
  catch (err) {
    log.debug(`loghq: could not determine attachment: ${err instanceof Error ? err.message : String(err)}`)
  }
}
