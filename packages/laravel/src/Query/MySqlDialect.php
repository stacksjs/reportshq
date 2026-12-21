<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Query;

/**
 * MySQL and MariaDB, which have no `date_trunc`.
 *
 * Truncation is done by formatting away the parts below the grain, which is
 * the usual idiom. A week starts on Monday: `%v` with `%x` is the ISO week
 * pair, and mixing `%V`/`%X` in would silently start weeks on Sunday for half
 * the report.
 */
final class MySqlDialect extends Dialect
{
    public function quote(string $identifier): string
    {
        return '`'.str_replace('`', '``', $identifier).'`';
    }

    public function bucket(string $column, string $grain, float $offsetHours, string $timezone = 'UTC'): string
    {
        $this->assertGrain($grain);

        $minutes = (int) round($offsetHours * 60);
        $shifted = $minutes === 0
            ? $column
            : "DATE_ADD({$column}, INTERVAL {$minutes} MINUTE)";

        return match ($grain) {
            'hour' => "DATE_FORMAT({$shifted}, '%Y-%m-%dT%H:00:00Z')",
            'day' => "DATE_FORMAT({$shifted}, '%Y-%m-%dT00:00:00Z')",
            // Back up to the Monday, then truncate to the day.
            'week' => "DATE_FORMAT(DATE_SUB({$shifted}, INTERVAL WEEKDAY({$shifted}) DAY), '%Y-%m-%dT00:00:00Z')",
            'month' => "DATE_FORMAT({$shifted}, '%Y-%m-01T00:00:00Z')",
            'quarter' => "CONCAT(YEAR({$shifted}), '-Q', QUARTER({$shifted}))",
            'year' => "DATE_FORMAT({$shifted}, '%Y')",
            'day_of_week' => "(WEEKDAY({$shifted}) + 1)",
            'hour_of_day' => "DATE_FORMAT({$shifted}, '%H:00')",
        };
    }

    public function contains(string $column): string
    {
        // Cast to CHAR and fold case so binary/case-sensitive collations and
        // non-string columns still match case-insensitively.
        return "LOWER(CAST({$column} AS CHAR)) LIKE LOWER(?) ESCAPE '!'";
    }
}
