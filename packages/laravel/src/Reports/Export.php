<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Reports;

use Stacks\Spreadsheets\Sheet;
use Stacks\Spreadsheets\Spreadsheet;

/**
 * A report, as a spreadsheet.
 *
 * Two shapes for two formats, and the difference is not an oversight.
 *
 * The xlsx gets a tab per block, named after the block, because that is what
 * somebody opening a workbook expects to find and because filtering a column to
 * read one chart is work a tab does for free.
 *
 * The CSV stays long: block, point, series, value, one row per data point. It
 * has no word for a tab, and one flat table a pivot can read beats several
 * stacked in a file with blank lines between them.
 *
 * A block that would not run contributes a row saying so rather than nothing.
 * A silent gap in an export is indistinguishable from a quiet week, and the
 * person reading the file is not the person who saw the error on the tile.
 */
final class Export
{
    public const HEADINGS = ['Block', 'Point', 'Series', 'Value'];

    /** What to call a block nobody named. The same words the palette uses. */
    private const LABELS = [
        'big_number' => 'Big number',
        'line' => 'Line',
        'area' => 'Area',
        'bar' => 'Bar',
        'donut' => 'Donut',
        'table' => 'Table',
        'funnel' => 'Funnel',
        'heatmap' => 'Heatmap',
        'note' => 'Note',
    ];

    /**
     * @param  list<array<string, mixed>>  $blocks  Rendered blocks, from the Runner.
     */
    public static function csv(array $blocks): string
    {
        $rows = [];

        foreach ($blocks as $block) {
            foreach (self::rows($block) as $row) {
                $rows[] = $row;
            }
        }

        return Spreadsheet::csv(new Sheet('Report', self::HEADINGS, $rows));
    }

    /**
     * @param  list<array<string, mixed>>  $blocks
     */
    public static function xlsx(array $blocks): string
    {
        $sheets = [];
        $usedNames = [];

        foreach ($blocks as $block) {
            if (($block['kind'] ?? null) === 'note') {
                continue;
            }

            $rows = [];

            foreach (self::rows($block) as $row) {
                // The block column goes: the tab already says which block this
                // is, and repeating it down every row is a column of one value.
                array_shift($row);
                $rows[] = $row;
            }

            $sheetName = self::sheetName(self::title($block), $usedNames);
            $sheets[] = new Sheet($sheetName, array_slice(self::HEADINGS, 1), $rows);
        }

        // A workbook with no sheets will not open, and a report of nothing but
        // notes is a real thing to export.
        return Spreadsheet::xlsx($sheets === [] ? [new Sheet('Report', self::HEADINGS, [])] : $sheets);
    }

    /** A filename somebody can find again in a downloads folder. */
    public static function filename(string $name, string $format, ?\DateTimeInterface $at = null): string
    {
        $slug = strtolower(trim(preg_replace('/[^\w\s-]/', '', $name) ?? ''));
        $slug = trim(preg_replace('/[\s_]+/', '-', $slug) ?? '', '-');
        $slug = trim(substr($slug === '' ? 'report' : $slug, 0, 60), '-') ?: 'report';
        $safeFormat = strtolower(preg_replace('/[^a-z0-9]/i', '', $format) ?? '') ?: 'csv';

        return $slug.'-'.($at ?? new \DateTimeImmutable)->format('Y-m-d').'.'.$safeFormat;
    }

    /**
     * One block, flattened.
     *
     * @param  array<string, mixed>  $block
     * @return list<list<string|int|float|null>>
     */
    private static function rows(array $block): array
    {
        $title = self::cell(self::title($block));

        if (($block['error'] ?? null) !== null) {
            return [[$title, 'error', self::cell((string) $block['error']), '']];
        }

        // A note has no numbers. Its prose stays in the Series column with an
        // empty Value cell so spreadsheet SUM/AVERAGE formulas ignore it cleanly.
        if (($block['kind'] ?? null) === 'note') {
            return [[$title, '', self::cell((string) ($block['body'] ?? '')), '']];
        }

        $rows = [];

        foreach ($block['series'] ?? [] as $series) {
            foreach ($series['points'] ?? [] as $point) {
                $rows[] = [
                    $title,
                    self::cell((string) ($point['t'] ?? '')),
                    self::cell((string) $series['key']),
                    $point['value'],
                ];
            }
        }

        if ($rows === []) {
            $rows[] = [$title, '', '(no data)', ''];
        }

        return $rows;
    }

    /**
     * Neutralize spreadsheet formula injection on string cells (`=`, `+`, `-`, `@`,
     * including leading whitespace or control characters `\t`, `\r`, `\n`).
     */
    private static function cell(string $value): string
    {
        if ($value !== '' && preg_match('/^(?:\s*[=+\-@]|[\t\r\n])/u', $value) === 1) {
            return "'".$value;
        }

        return $value;
    }

    /**
     * Produce an OOXML-legal, <= 31-char, case-insensitively unique worksheet name.
     *
     * @param  array<string, true>  $usedNames
     */
    private static function sheetName(string $raw, array &$usedNames): string
    {
        // Strip control chars and Excel-forbidden punctuation globally, then trim
        // whitespace and apostrophes both before and after 31-char truncation.
        $clean = preg_replace('/[\x00-\x1F\x7F]+/', ' ', $raw) ?? '';
        $clean = preg_replace('/[\[\]:*?\/\\\\]/', '', $clean) ?? '';
        $clean = trim($clean, " \t\n\r\0\x0B'");
        if ($clean === '') {
            $clean = 'Block';
        }

        // Excel reserves the worksheet name "History" (case-insensitive).
        if (mb_strtolower($clean) === 'history') {
            $clean = 'History Data';
        }

        $base = trim(mb_substr($clean, 0, 31), " \t\n\r\0\x0B'");
        if ($base === '') {
            $base = 'Block';
        }
        $candidate = $base;
        $suffix = 2;

        while (isset($usedNames[mb_strtolower($candidate)])) {
            $tag = " ({$suffix})";
            $prefix = trim(mb_substr($base, 0, max(1, 31 - mb_strlen($tag))), " \t\n\r\0\x0B'");
            $candidate = ($prefix === '' ? 'Block' : $prefix).$tag;
            $suffix++;
        }

        $usedNames[mb_strtolower($candidate)] = true;

        return $candidate;
    }

    /** @param array<string, mixed> $block */
    private static function title(array $block): string
    {
        $title = (string) ($block['title'] ?? '');

        if ($title !== '') {
            return $title;
        }

        return self::LABELS[(string) ($block['kind'] ?? '')] ?? 'Block';
    }
}
