import { schedule } from '@stacksjs/scheduler'

type JobName = Parameters<typeof schedule.job>[0]

/**
 * Scheduled maintenance for this application's auth and connect tables.
 * Customer report schedules run inside the customer's own application.
 */
export default function (): void {
  schedule
    .job('PruneExpiredAuthState' as JobName)
    .daily()
    .withoutOverlapping()
    .onOneServer()
}
