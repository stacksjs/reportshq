<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Query;

/**
 * Postgres, which has `date_trunc` and means it.
 *
 * The offset is applied as an interval rather than through `AT TIME ZONE`,
 * because the column may be `timestamp` or `timestamptz` and the two behave
 * differently under that operator. Adding an interval is the same arithmetic
 * either way.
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
        // Normalize to UTC wall-clock before adding the offset so timestamptz columns
        // are not shifted twice by the Postgres session timezone.
        $base = "({$column} AT TIME ZONE 'UTC')";
        $shifted = $minutes === 0
            ? $base
            : "({$base} + INTERVAL '{$minutes} minutes')";

        $format = match ($grain) {
            'hour' => 'YYYY-MM-DD"T"HH24:00:00"Z"',
            'day', 'week' => 'YYYY-MM-DD"T"00:00:00"Z"',
            'month' => 'YYYY-MM-01"T"00:00:00"Z"',
        };

        return "to_char(date_trunc('{$grain}', {$shifted}), '{$format}')";
    }

    public function contains(string $column): string
    {
        // ILIKE rather than LOWER() on both sides, so an index on the column
        // still has a chance of being used.
        return "{$column} ILIKE ? ESCAPE '!'";
    }
}
