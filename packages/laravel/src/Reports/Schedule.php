<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Reports;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A report, emailed on a cadence.
 *
 * `last_run_at` is the only defence against sending twice, and it is written
 * before the mail goes rather than after. A crash between the two sends nothing
 * and looks like a missed day; a crash the other way round sends the same
 * report to everybody again, and the second is the one people notice.
 */
class Schedule extends Model
{
    public const CADENCES = ['daily', 'weekly', 'monthly'];

    protected $table = 'reportshq_schedules';

    protected $fillable = [
        'report_id',
        'cadence',
        'hour',
        'recipients',
        'format',
        'enabled',
        'last_run_at',
    ];

    protected function casts(): array
    {
        return [
            'enabled' => 'boolean',
            'hour' => 'integer',
            'last_run_at' => 'datetime',
        ];
    }

    public function report(): BelongsTo
    {
        return $this->belongsTo(Report::class, 'report_id');
    }

    /** @return list<string> */
    public function recipientList(): array
    {
        $raw = array_map('trim', explode(',', (string) $this->recipients));
        $seen = [];
        $unique = [];

        foreach ($raw as $email) {
            if ($email === '' || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
                continue;
            }

            $key = strtolower($email);
            if (isset($seen[$key])) {
                continue;
            }

            $seen[$key] = true;
            $unique[] = $email;
        }

        return $unique;
    }

    /**
     * Whether this is due, read in the report's own timezone.
     *
     * The zone matters more here than anywhere else in the product: a weekly
     * report set for Monday at eight is a promise about somebody's morning, and
     * computing it in UTC delivers it on Sunday evening for half the world.
     */
    public function isDue(\DateTimeInterface $now): bool
    {
        if (! $this->enabled) {
            return false;
        }

        try {
            $zone = new \DateTimeZone((string) ($this->report?->timezone ?? 'UTC'));
        } catch (\Throwable) {
            $zone = new \DateTimeZone('UTC');
        }

        $local = \DateTimeImmutable::createFromInterface($now)->setTimezone($zone);
        $hour = max(0, min(23, (int) $this->hour));

        if ((int) $local->format('G') < $hour) {
            return false;
        }

        $shouldRun = match ($this->cadence) {
            'daily' => true,
            'weekly' => $local->format('N') === '1',
            'monthly' => $local->format('j') === '1',
            default => false,
        };

        if (! $shouldRun) {
            return false;
        }

        if ($this->last_run_at === null) {
            return true;
        }

        // Same or future local day means it has already gone (resilient to minor clock skew).
        $lastLocalDate = \DateTimeImmutable::createFromInterface($this->last_run_at)
            ->setTimezone($zone)
            ->format('Y-m-d');

        return $lastLocalDate < $local->format('Y-m-d');
    }
}
