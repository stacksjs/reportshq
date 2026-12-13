<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Reports;

use Illuminate\Support\Facades\Mail;
use ReportsHQ\Laravel\Mail\ScheduledReport;

/**
 * Sending the reports that are due.
 *
 * Called from a console command the application schedules hourly. Hourly is the
 * finest a cadence needs, and running it more often costs one indexed query per
 * run and changes nothing, since `last_run_at` is what decides.
 */
final class Delivery
{
    public function __construct(private readonly Runner $runner) {}

    /**
     * @return list<array{schedule: int, recipients: int}> What was sent.
     */
    public function run(?\DateTimeInterface $now = null): array
    {
        $now ??= now();
        $sent = [];

        $schedules = Schedule::query()->with('report')->where('enabled', true)->get();

        foreach ($schedules as $schedule) {
            if ($schedule->report === null || ! $schedule->isDue($now)) {
                continue;
            }

            $recipients = $schedule->recipientList();

            if ($recipients === []) {
                continue;
            }

            $publishedBlocks = $schedule->report->publishedRevisionBlocks();

            if ($publishedBlocks === null) {
                continue;
            }

            // Atomic conditional claim in UTC so concurrent cron workers cannot
            // deliver the same schedule twice or fail comparisons across timezones.
            $nowUtc = \DateTimeImmutable::createFromInterface($now)->setTimezone(new \DateTimeZone('UTC'));
            $previousRun = $schedule->last_run_at;
            $claim = Schedule::query()
                ->whereKey($schedule->id)
                ->where('enabled', true);

            if ($previousRun === null) {
                $claim->whereNull('last_run_at');
            } else {
                $previousUtc = \DateTimeImmutable::createFromInterface($previousRun)
                    ->setTimezone(new \DateTimeZone('UTC'))
                    ->format('Y-m-d H:i:s');
                $claim->where('last_run_at', $previousUtc);
            }

            if ($claim->update(['last_run_at' => $nowUtc->format('Y-m-d H:i:s')]) === 0) {
                continue;
            }

            try {
                $blocks = $this->runner->report(
                    $publishedBlocks,
                    $schedule->report->timezone,
                );

                // Queue individually so recipients do not see each other's addresses.
                foreach ($recipients as $recipient) {
                    Mail::to($recipient)->queue(new ScheduledReport($schedule->report, $blocks, $schedule->format));
                }

                $sent[] = ['schedule' => (int) $schedule->id, 'recipients' => count($recipients)];
            } catch (\Throwable $error) {
                error_log('[reportshq] scheduled delivery failed for schedule '.$schedule->id.': '.$error->getMessage());
            }
        }

        return $sent;
    }
}
