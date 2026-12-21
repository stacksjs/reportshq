<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Query;

/**
 * SQLite, which is the scaffold's default and every Laravel test suite.
 *
 * `strftime` does the truncation. The week case is the awkward one: SQLite
 * counts `%w` from Sunday, so a Monday start needs the Sunday case mapped to 6
 * rather than 0, which is what the `%w = 0` branch below is for. Getting it
 * wrong moves a seventh of every week's rows into the wrong bucket, which
 * looks like a quiet Monday rather than like a bug.
 */
final class SqliteDialect extends Dialect
{
    public function quote(string $identifier): string
    {
        return '"'.str_replace('"', '""', $identifier).'"';
    }

    public function bucket(string $column, string $grain, float $offsetHours, string $timezone = 'UTC'): string
    {
        $this->assertGrain($grain);

        $minutes = (int) round($offsetHours * 60);
        $shift = $minutes === 0
            ? ''
            : ", '".($minutes > 0 ? '+' : '').$minutes." minutes'";

        return match ($grain) {
            'hour' => "strftime('%Y-%m-%dT%H:00:00Z', {$column}{$shift})",
            'day' => "strftime('%Y-%m-%dT00:00:00Z', {$column}{$shift})",
            'week' => "strftime('%Y-%m-%dT00:00:00Z', {$column}{$shift}, "
                ."'-' || ((strftime('%w', {$column}{$shift}) + 6) % 7) || ' days')",
            'month' => "strftime('%Y-%m-01T00:00:00Z', {$column}{$shift})",
            'quarter' => "strftime('%Y', {$column}{$shift}) || '-Q' || ((CAST(strftime('%m', {$column}{$shift}) AS INTEGER) - 1) / 3 + 1)",
            'year' => "strftime('%Y', {$column}{$shift})",
            'day_of_week' => "(((CAST(strftime('%w', {$column}{$shift}) AS INTEGER) + 6) % 7) + 1)",
            'hour_of_day' => "strftime('%H:00', {$column}{$shift})",
        };
    }

    public function compareTimestamp(string $column, string $operator): string
    {
        // SQLite stores timestamps as TEXT and `'T' > ' '`; wrapping both sides
        // in datetime() normalizes ISO-8601 and space-separated literals alike.
        return "datetime({$column}) {$operator} datetime(?)";
    }

    public function contains(string $column): string
    {
        // SQLite's LIKE is case insensitive for ASCII only; cast to TEXT so
        // numeric/enum columns also work cleanly.
        return "LOWER(CAST({$column} AS TEXT)) LIKE LOWER(?) ESCAPE '!'";
    }
}
