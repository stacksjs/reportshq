<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Charts;

/**
 * Numbers and dates as a person reads them.
 *
 * Ported from the TypeScript engine's `charts.ts` deliberately rather than
 * reinvented: a customer moving between the hosted product and this one should
 * see the same axis labels, and "1.2k" in one place beside "1,234" in the other
 * reads as two products rather than one.
 */
final class Format
{
    /** Numbers a person reads at a glance: 1.2k, 3.4M, 12.3. */
    public static function compact(float|int $value): string
    {
        $num = (float) $value;
        if (! is_finite($num)) {
            return '0';
        }

        // Normalize -0.0 and sub-half-cent values that would otherwise format as "-0.00".
        if (abs($num) < 0.005) {
            return '0';
        }

        $abs = abs($num);

        // Promote boundary values (e.g. 999,999.96 -> 1.0M, not 1,000.0k).
        if ($abs >= 999_950_000) {
            return number_format($num / 1_000_000_000, 1).'B';
        }

        if ($abs >= 999_950) {
            return number_format($num / 1_000_000, 1).'M';
        }

        // Not at 1000: "1.0k" for 1200 loses more than it saves, and a
        // four figure number is still readable with a separator.
        if ($abs >= 10_000) {
            return number_format($num / 1000, 1).'k';
        }

        if ($abs >= 1000) {
            return number_format(round($num));
        }

        if ($num === floor($num)) {
            return (string) (int) $num;
        }

        return number_format($num, 2);
    }

    /** Currency, without inventing precision it does not have. */
    public static function money(float|int $value, string $currency = 'USD'): string
    {
        $num = (float) $value;
        if (! is_finite($num) || abs($num) < 0.005) {
            $num = 0.0;
        }

        $symbol = match (strtoupper($currency)) {
            'USD' => '$',
            'EUR' => '€',
            'GBP' => '£',
            default => '',
        };

        $decimals = abs($num) >= 1000 ? 0 : 2;
        $formatted = number_format($num, $decimals);

        return $symbol === ''
            ? $formatted.' '.strtoupper($currency)
            : ($num < 0 ? '-'.$symbol.ltrim($formatted, '-') : $symbol.$formatted);
    }

    /** A signed percentage, or a dash when there is nothing to compare against. */
    public static function delta(?float $change): string
    {
        if ($change === null || ! is_finite($change)) {
            return '-';
        }

        $percent = $change * 100;
        $rounded = abs($percent) >= 100 ? round($percent) : round($percent * 10) / 10;

        if ($rounded == 0.0) {
            return '0%';
        }

        // Rendered plainly rather than through `compact`, which pads a decimal
        // to two places: a rise of 12.3% is not "12.30%", and the extra zero on
        // a delta reads as precision the comparison does not have.
        $rendered = rtrim(rtrim(number_format($rounded, 1, '.', ','), '0'), '.');

        return ($rounded > 0 ? '+' : '').$rendered.'%';
    }

    /**
     * A bucket's label at the grain it was bucketed by.
     *
     * An hourly axis wants the hour and a monthly one does not, and showing the
     * same string for both is how a month chart ends up reading as twelve
     * copies of the first of the month.
     */
    public static function shortDate(?string $at, string $grain = 'day'): string
    {
        if ($at === null || $at === '') {
            return '';
        }

        try {
            $moment = new \DateTimeImmutable($at);
        } catch (\Throwable) {
            return $at;
        }

        return match ($grain) {
            'hour' => $moment->format('j M H:i'),
            'month' => $moment->format('M Y'),
            default => $moment->format('j M'),
        };
    }
}
