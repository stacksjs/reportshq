<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Query;

/**
 * Relative date presets resolved into inclusive `YYYY-MM-DD` calendar bounds
 * in the reader's timezone. Matches `@reportshq/stacks` `resolveDatePreset()`.
 */
final class DatePreset
{
    public const PRESETS = [
        '7d',
        '14d',
        '30d',
        '90d',
        'mtd',
        'qtd',
        'ytd',
        'last_month',
        'last_quarter',
        'last_year',
    ];

    public static function isValid(mixed $value): bool
    {
        return is_string($value) && in_array($value, self::PRESETS, true);
    }

    /**
     * @return array{from: string, to: string}
     */
    public static function resolve(
        string $preset,
        string $timezone = 'UTC',
        ?\DateTimeInterface $now = null,
    ): array {
        if (! self::isValid($preset)) {
            throw new \InvalidArgumentException(
                "Unknown date preset '{$preset}'. Known: ".implode(', ', self::PRESETS).'.'
            );
        }

        try {
            $zone = new \DateTimeZone($timezone !== '' ? $timezone : 'UTC');
        } catch (\Throwable) {
            $zone = new \DateTimeZone('UTC');
        }

        $today = $now !== null
            ? \DateTimeImmutable::createFromInterface($now)->setTimezone($zone)
            : new \DateTimeImmutable('now', $zone);
        $todayYmd = $today->format('Y-m-d');
        $year = (int) $today->format('Y');
        $month = (int) $today->format('n');

        return match ($preset) {
            '7d' => ['from' => $today->modify('-6 days')->format('Y-m-d'), 'to' => $todayYmd],
            '14d' => ['from' => $today->modify('-13 days')->format('Y-m-d'), 'to' => $todayYmd],
            '30d' => ['from' => $today->modify('-29 days')->format('Y-m-d'), 'to' => $todayYmd],
            '90d' => ['from' => $today->modify('-89 days')->format('Y-m-d'), 'to' => $todayYmd],
            'mtd' => ['from' => sprintf('%04d-%02d-01', $year, $month), 'to' => $todayYmd],
            'qtd' => [
                'from' => sprintf('%04d-%02d-01', $year, (int) (floor(($month - 1) / 3) * 3) + 1),
                'to' => $todayYmd,
            ],
            'ytd' => ['from' => sprintf('%04d-01-01', $year), 'to' => $todayYmd],
            'last_month' => self::lastMonth($year, $month, $zone),
            'last_quarter' => self::lastQuarter($year, $month, $zone),
            'last_year' => [
                'from' => sprintf('%04d-01-01', $year - 1),
                'to' => sprintf('%04d-12-31', $year - 1),
            ],
        };
    }

    /**
     * @return array{from: string, to: string}
     */
    private static function lastMonth(int $year, int $month, \DateTimeZone $zone): array
    {
        $prevYear = $month === 1 ? $year - 1 : $year;
        $prevMonth = $month === 1 ? 12 : $month - 1;
        $first = new \DateTimeImmutable(sprintf('%04d-%02d-01', $prevYear, $prevMonth), $zone);

        return [
            'from' => $first->format('Y-m-d'),
            'to' => $first->format('Y-m-t'),
        ];
    }

    /**
     * @return array{from: string, to: string}
     */
    private static function lastQuarter(int $year, int $month, \DateTimeZone $zone): array
    {
        $currentQ = (int) floor(($month - 1) / 3);
        $prevQ = $currentQ === 0 ? 3 : $currentQ - 1;
        $prevYear = $currentQ === 0 ? $year - 1 : $year;
        $startMonth = $prevQ * 3 + 1;
        $endMonth = $startMonth + 2;
        $end = new \DateTimeImmutable(sprintf('%04d-%02d-01', $prevYear, $endMonth), $zone);

        return [
            'from' => sprintf('%04d-%02d-01', $prevYear, $startMonth),
            'to' => $end->format('Y-m-t'),
        ];
    }
}
