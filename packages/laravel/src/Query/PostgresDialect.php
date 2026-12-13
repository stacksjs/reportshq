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

    public function bucket(string $column, string $grain, float $offsetHours): string
    {
        $this->assertGrain($grain);

        $minutes = (int) round($offsetHours * 60);
        $shifted = $minutes === 0
            ? $column
            : "({$column} + INTERVAL '{$minutes} minutes')";

        $format = match ($grain) {
            'hour' => 'YYYY-MM-DD"T"HH24:00:00"Z"',
            'day', 'week' => 'YYYY-MM-DD"T"00:00:00"Z"',
            'month' => 'YYYY-MM-01"T"00:00:00"Z"',
        };

        return "to_char(date_trunc('{$grain}', {$shifted}), '{$format}')";
    }

    public function contains(string $column): string
    {
        // Cast to TEXT so ILIKE also works safely on UUID, integer, and enum columns.
        return "CAST({$column} AS TEXT) ILIKE ? ESCAPE '!'";
    }

    public function normalizeTimestamp(string $value): string
    {
        $trimmed = trim($value);
        if ($trimmed === '') {
            return $value;
        }

        try {
            $parsed = new \DateTimeImmutable($trimmed, new \DateTimeZone('UTC'));

            return $parsed->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z');
        } catch (\Throwable) {
            return $value;
        }
    }

    public function orderByDesc(string $column): string
    {
        return "{$column} DESC NULLS LAST";
    }
}
