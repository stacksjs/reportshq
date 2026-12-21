<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Query;

/**
 * The handful of expressions that are written differently in each database.
 *
 * Only two things genuinely differ: how an identifier is quoted, and how a
 * timestamp is truncated to a day, week or month in somebody's timezone. The
 * second is the one every time series depends on, and getting it wrong moves
 * rows between buckets rather than failing, so it is worth writing out per
 * database instead of hoping one expression works everywhere.
 *
 * The zone is applied as a **fixed offset in hours**, computed once for the
 * range rather than per row. That is exactly correct except across a daylight
 * saving boundary, where one bucket is an hour wide or three. The trade is
 * worth naming, and it is the same one the TypeScript engine made: a chart is
 * off by an hour on two days a year, and is never off by a whole row. Asking
 * the database to resolve a named zone per row means MySQL needs its timezone
 * tables loaded, which plenty of installations do not have, and SQLite cannot
 * do it at all.
 */
abstract class Dialect
{
    public const GRAINS = ['hour', 'day', 'week', 'month', 'quarter', 'year', 'day_of_week', 'hour_of_day'];

    abstract public function quote(string $identifier): string;

    /** Truncate a timestamp column to the start of its bucket. */
    abstract public function bucket(string $column, string $grain, float $offsetHours, string $timezone = 'UTC'): string;

    /** Case insensitive containment, which is what a `contains` filter means. */
    abstract public function contains(string $column): string;

    /** Quote a table identifier, optionally schema-qualified (`schema.table`). */
    public function quoteTable(string $table): string
    {
        $parts = explode('.', $table);
        if (count($parts) > 2) {
            throw new \InvalidArgumentException("Invalid table identifier '{$table}'.");
        }
        foreach ($parts as $part) {
            if ($part === '') {
                throw new \InvalidArgumentException("Invalid table identifier '{$table}'.");
            }
        }

        return implode('.', array_map(fn (string $part): string => $this->quote($part), $parts));
    }

    public function qualify(string $table, string $column): string
    {
        return $this->quoteTable($table).'.'.$this->quote($column);
    }

    /** Timestamp range comparison expression (`>=`, `<`, etc.). */
    public function compareTimestamp(string $column, string $operator): string
    {
        return "{$column} {$operator} ?";
    }

    /**
     * Format a range bound for comparison against this database's default
     * timestamp storage (`Y-m-d H:i:s` in UTC for SQLite and MySQL).
     *
     * Date-only bounds (`YYYY-MM-DD`) are interpreted in the report's timezone,
     * and an end bound advances by one calendar day so `< to` includes the full day.
     */
    public function normalizeTimestamp(
        string $value,
        string $timezone = 'UTC',
        bool $dateOnlyEndExclusive = false,
    ): string {
        $parsed = $this->parseTimestamp($value, $timezone, $dateOnlyEndExclusive);
        if ($parsed === null) {
            throw new \InvalidArgumentException("Invalid date/timestamp bound '{$value}'.");
        }

        return $parsed->format('Y-m-d H:i:s');
    }

    /** Parse a timestamp or date-only bound into UTC epoch seconds, or throw on invalid input. */
    public function parseUtcTimestamp(
        string $value,
        string $timezone = 'UTC',
        bool $dateOnlyEndExclusive = false,
    ): \DateTimeImmutable {
        $parsed = $this->parseTimestamp($value, $timezone, $dateOnlyEndExclusive);
        if ($parsed === null) {
            throw new \InvalidArgumentException("Invalid date/timestamp bound '{$value}'.");
        }

        return $parsed;
    }

    protected function parseTimestamp(
        string $value,
        string $timezone = 'UTC',
        bool $dateOnlyEndExclusive = false,
    ): ?\DateTimeImmutable {
        $trimmed = trim($value);
        if ($trimmed === '') {
            return null;
        }

        try {
            $utc = new \DateTimeZone('UTC');
            if (preg_match('/^\d{4}-\d{2}-\d{2}\z/', $trimmed) === 1) {
                try {
                    $zone = new \DateTimeZone($timezone !== '' ? $timezone : 'UTC');
                } catch (\Throwable) {
                    $zone = $utc;
                }

                $local = \DateTimeImmutable::createFromFormat('!Y-m-d', $trimmed, $zone);
                if ($local === false || $local->format('Y-m-d') !== $trimmed) {
                    return null;
                }

                if ($dateOnlyEndExclusive) {
                    $local = $local->modify('+1 day');
                }

                return $local->setTimezone($utc);
            }

            $parsed = new \DateTimeImmutable($trimmed, $utc);

            return $parsed->setTimezone($utc);
        } catch (\Throwable) {
            return null;
        }
    }

    /** Descending order clause for grouped metric totals. */
    public function orderByDesc(string $column): string
    {
        return "{$column} DESC";
    }

    protected function assertGrain(string $grain): void
    {
        if (! in_array($grain, self::GRAINS, true)) {
            throw new \InvalidArgumentException(
                "Unknown grain '{$grain}'. Known: ".implode(', ', self::GRAINS).'.'
            );
        }
    }

    public static function for(string $driver): self
    {
        return match ($driver) {
            'pgsql' => new PostgresDialect,
            'mysql', 'mariadb' => new MySqlDialect,
            'sqlite' => new SqliteDialect,
            default => throw new \InvalidArgumentException(
                "No dialect for '{$driver}'. Supported: pgsql, mysql, mariadb, sqlite."
            ),
        };
    }
}
