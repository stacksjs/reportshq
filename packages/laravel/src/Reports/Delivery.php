<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Reports;

use Illuminate\Support\Facades\Log;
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
    private int $failures = 0;

    public function __construct(private readonly Runner $runner) {}

    public function lastFailures(): int
    {
        return $this->failures;
    }

    /**
     * @return list<array{schedule: int, recipients: int}> What was sent.
     */
    public function run(?\DateTimeInterface $now = null): array
    {
        $now ??= now();
        $sent = [];
        $this->failures = 0;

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

            // Atomic conditional claim using the column's raw stored value and the
            // model's own storage formatter so non-UTC app.timezone configurations
            // compare in the exact format persisted in the database.
            $previousRaw = $schedule->getRawOriginal('last_run_at');
            $nowStored = $schedule->fromDateTime($now);
            $claim = Schedule::query()
                ->whereKey($schedule->id)
                ->where('enabled', true);

            if ($previousRaw === null) {
                $claim->whereNull('last_run_at');
            } else {
                $claim->where('last_run_at', $previousRaw);
            }

            if ($claim->update(['last_run_at' => $nowStored]) === 0) {
                continue;
            }

            $queuedCount = 0;

            try {
                $blocks = $this->runner->report(
                    $publishedBlocks,
                    $schedule->report->timezone,
                );

                // Build the CSV/XLSX attachment once per schedule and base64-encode
                // it so binary XLSX ZIP bytes stay valid UTF-8 in JSON queue payloads.
                $attachmentBase64 = null;
                if ($schedule->format === 'csv') {
                    $attachmentBase64 = base64_encode(Export::csv($blocks));
                } elseif ($schedule->format === 'xlsx') {
                    $attachmentBase64 = base64_encode(Export::xlsx($blocks));
                }

                // Queue individually so recipients do not see each other's addresses.
                foreach ($recipients as $recipient) {
                    Mail::to($recipient)->queue(new ScheduledReport($schedule->report, $blocks, $schedule->format, $attachmentBase64, true));
                    $queuedCount++;
                }

                $sent[] = ['schedule' => (int) $schedule->id, 'recipients' => $queuedCount];
            } catch (\Throwable $error) {
                $this->failures++;

                // If nothing was queued yet, release the claim so the next scheduler tick can retry.
                if ($queuedCount === 0) {
                    try {
                        Schedule::query()
                            ->whereKey($schedule->id)
                            ->where('last_run_at', $nowStored)
                            ->update(['last_run_at' => $previousRaw]);
                    } catch (\Throwable) {
                        // Best-effort rollback; keep reporting the primary failure.
                    }
                }

                $this->logError($schedule->id, $error);
            }
        }

        return $sent;
    }

    private function logError(mixed $scheduleId, \Throwable $error): void
    {
        $message = '[reportshq] scheduled delivery failed for schedule '.$scheduleId.': '.$error->getMessage();

        if (class_exists(Log::class) && Log::getFacadeRoot() !== null) {
            Log::error($message, ['schedule_id' => $scheduleId, 'exception' => $error]);

            return;
        }

        error_log($message);
    }
}
