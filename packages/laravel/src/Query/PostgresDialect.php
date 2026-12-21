<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Query;

/**
 * Postgres, which has `date_trunc` and means it.
 *
 * The offset is applied as an interval rather than through `AT TIME ZONE`,
 * because Laravel's default `timestamps()` creates `timestamp without time zone`
 * columns where `AT TIME ZONE 'UTC'` flips the type to `timestamptz` and shifts
 * buckets by the session `TimeZone` while disabling expression indexes. Adding
 * an interval is the same arithmetic either way.
 */
final class PostgresDialect extends Dialect
{
    public function quote(string $identifier): string
    {
        return '"'.str_replace('"', '""', $identifier).'"';
    }

    public function bucket(string $column, string $grain, float $offsetHours, string $timezone = 'UTC'): string
    {
        $this->assertGrain($grain);

        $safeZone = $this->resolveIanaTimezone($timezone);
        if ($safeZone !== null) {
            // Double AT TIME ZONE handles Laravel's UTC naive `timestamp` columns
            // independently of session TimeZone and stays DST-exact per row.
            $shifted = $safeZone === 'UTC'
                ? $column
                : "(({$column} AT TIME ZONE 'UTC') AT TIME ZONE '{$safeZone}')";
        } else {
            $minutes = (int) round($offsetHours * 60);
            $shifted = $minutes === 0
                ? $column
                : "({$column} + INTERVAL '{$minutes} minutes')";
        }

        if ($grain === 'day_of_week') {
            return "CAST(EXTRACT(ISODOW FROM {$shifted}) AS INTEGER)";
        }

        if ($grain === 'hour_of_day') {
            return "to_char({$shifted}, 'HH24\":00\"')";
        }

        $format = match ($grain) {
            'hour' => 'YYYY-MM-DD"T"HH24:00:00"Z"',
            'day', 'week' => 'YYYY-MM-DD"T"00:00:00"Z"',
            'month' => 'YYYY-MM-01"T"00:00:00"Z"',
            'quarter' => 'YYYY-"Q"Q',
            'year' => 'YYYY',
        };

        return "to_char(date_trunc('{$grain}', {$shifted}), '{$format}')";
    }

    private function resolveIanaTimezone(string $timezone): ?string
    {
        $trimmed = trim($timezone);
        if ($trimmed === '' || strtoupper($trimmed) === 'UTC' || $trimmed === 'Etc/UTC') {
            return 'UTC';
        }
        if (preg_match('/^[A-Za-z0-9_\/+\-]+\z/', $trimmed) !== 1) {
            return null;
        }
        try {
            new \DateTimeZone($trimmed);

            return $trimmed;
        } catch (\Throwable) {
            return null;
        }
    }

    public function contains(string $column): string
    {
        // Cast to TEXT so ILIKE also works safely on UUID, integer, and enum columns.
        return "CAST({$column} AS TEXT) ILIKE ? ESCAPE '!'";
    }

    public function normalizeTimestamp(
        string $value,
        string $timezone = 'UTC',
        bool $dateOnlyEndExclusive = false,
    ): string {
        return $this->parseUtcTimestamp($value, $timezone, $dateOnlyEndExclusive)->format('Y-m-d\TH:i:s\Z');
    }

    public function orderByDesc(string $column): string
    {
        return "{$column} DESC NULLS LAST";
    }
}
