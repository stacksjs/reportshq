<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Http;

use Illuminate\Contracts\Support\Responsable;
use Illuminate\Contracts\View\View;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use ReportsHQ\Laravel\Query\DatePreset;
use ReportsHQ\Laravel\Reports\Export;
use ReportsHQ\Laravel\Reports\Report;
use ReportsHQ\Laravel\Reports\Runner;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Reading a report.
 *
 * Read only, deliberately and for now. A report that renders correctly and
 * cannot be edited is worth more than a builder producing numbers nobody
 * trusts, so this ships before the arranging does.
 *
 * There is no authorisation here beyond the middleware an application puts in
 * front of the routes, and that is stated rather than implied: this package
 * cannot know which of your users may see a total of everybody's orders, and
 * guessing would be worse than saying so. `reportshq.middleware` is where an
 * application answers it, and the default is `web` plus nothing, which is the
 * honest default for a package that is mounted knowingly.
 */
final class ReportController
{
    public function index(): Responsable|View
    {
        return view('reportshq::index', [
            'reports' => Report::query()->orderByDesc('updated_at')->get(),
        ]);
    }

    public function show(Request $request, Runner $runner, string $slug): View
    {
        $report = $this->find($slug);

        // The report's own zone, never the reader's. "Yesterday" has to mean
        // the same day for everybody looking at the same numbers, or two people
        // comparing notes on a call disagree about a total neither has
        // mistyped.
        $from = $this->validDateParam($request->query('from'));
        $to = $this->validDateParam($request->query('to'));
        $preset = $this->validPresetParam($request->query('preset'));
        $filters = $this->extractFilters($request);
        if ($from === false || $to === false || ($from !== null && $to !== null && $this->isRangeInverted($from, $to, $report->timezone))) {
            abort(422, 'Invalid date range parameters.');
        }

        $blocks = $runner->report(
            $report->publishedBlocks(),
            $report->timezone,
            $from,
            $to,
            $filters,
            $from === null && $to === null ? $preset : null,
        );

        return view('reportshq::report', ['report' => $report, 'blocks' => $blocks, 'preset' => $preset]);
    }

    /**
     * The report as a spreadsheet.
     *
     * Streamed straight out rather than written somewhere and linked. The
     * hosted product stored an export, signed a URL for it and expired the
     * thing after an hour, all of which exists because the file lived on a
     * different machine from the reader. Here it does not: the numbers are one
     * query away, so generating on demand is simpler, has nothing to clean up,
     * and cannot serve somebody a stale copy.
     */
    public function download(Request $request, Runner $runner, string $slug, string $format): Response
    {
        if (! in_array($format, ['csv', 'xlsx'], true)) {
            throw new NotFoundHttpException("Reports export as csv or xlsx, not '{$format}'.");
        }

        $report = $this->find($slug);
        $from = $this->validDateParam($request->query('from'));
        $to = $this->validDateParam($request->query('to'));
        $preset = $this->validPresetParam($request->query('preset'));
        $filters = $this->extractFilters($request);
        if ($from === false || $to === false || ($from !== null && $to !== null && $this->isRangeInverted($from, $to, $report->timezone))) {
            abort(422, 'Invalid date range parameters.');
        }

        $blocks = $runner->report(
            $report->publishedBlocks(),
            $report->timezone,
            $from,
            $to,
            $filters,
            $from === null && $to === null ? $preset : null,
        );

        $bytes = $format === 'csv' ? Export::csv($blocks) : Export::xlsx($blocks);

        return response($bytes, 200, [
            'Content-Type' => $format === 'csv'
                ? 'text/csv; charset=utf-8'
                : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Length' => (string) strlen($bytes),
            'Content-Disposition' => 'attachment; filename="'.Export::filename($report->name, $format).'"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function validDateParam(mixed $raw): string|null|false
    {
        if ($raw === null || $raw === '') {
            return null;
        }
        if (! is_string($raw)) {
            return false;
        }
        $trimmed = trim($raw);
        if ($trimmed === '') {
            return null;
        }

        if (preg_match('/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:?\d{2})?)?\z/', $trimmed, $m) !== 1) {
            return false;
        }

        if (! checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
            return false;
        }

        try {
            new \DateTimeImmutable($trimmed, new \DateTimeZone('UTC'));

            return $trimmed;
        } catch (\Throwable) {
            return false;
        }
    }

    private function isRangeInverted(string $from, string $to, string $timezone = 'UTC'): bool
    {
        try {
            $utc = new \DateTimeZone('UTC');
            try {
                $zone = new \DateTimeZone($timezone !== '' ? $timezone : 'UTC');
            } catch (\Throwable) {
                $zone = $utc;
            }
            $start = preg_match('/^\d{4}-\d{2}-\d{2}\z/', $from) === 1
                ? \DateTimeImmutable::createFromFormat('!Y-m-d', $from, $zone)
                : new \DateTimeImmutable($from, $utc);
            $end = preg_match('/^\d{4}-\d{2}-\d{2}\z/', $to) === 1
                ? \DateTimeImmutable::createFromFormat('!Y-m-d', $to, $zone)?->modify('+1 day')
                : new \DateTimeImmutable($to, $utc);

            if (! $start instanceof \DateTimeImmutable || ! $end instanceof \DateTimeImmutable) {
                return true;
            }

            return $start->setTimezone($utc) >= $end->setTimezone($utc);
        } catch (\Throwable) {
            return true;
        }
    }

    private function validPresetParam(mixed $raw): ?string
    {
        if (! is_string($raw)) {
            return null;
        }
        $trimmed = trim($raw);

        return DatePreset::isValid($trimmed) ? $trimmed : null;
    }

    /** @return array<string, mixed> */
    private function extractFilters(Request $request): array
    {
        $filters = [];
        $rawFilter = $request->query('filter');
        if (is_array($rawFilter)) {
            foreach ($rawFilter as $k => $v) {
                if (is_string($k) && preg_match('/^[A-Za-z_]\w*$/', $k) === 1 && $v !== null && $v !== '') {
                    $filters[$k] = $v;
                }
            }
        }
        foreach ($request->query() as $k => $v) {
            if (! is_string($k) || ! str_starts_with($k, 'filter.')) {
                continue;
            }
            $field = substr($k, 7);
            if ($field !== '' && preg_match('/^[A-Za-z_]\w*$/', $field) === 1 && $v !== null && $v !== '') {
                $filters[$field] = $v;
            }
        }

        return $filters;
    }

    private function find(string $slug): Report
    {
        $report = Report::query()->where('slug', $slug)->first();

        if ($report === null) {
            throw new NotFoundHttpException("No report called '{$slug}'.");
        }

        return $report;
    }
}
