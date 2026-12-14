<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Filament;

use Filament\Pages\Page;
use Filament\Panel;
use Livewire\Attributes\Locked;
use ReportsHQ\Laravel\Reports\Report;
use ReportsHQ\Laravel\Reports\Runner;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * One report, inside the panel.
 *
 * Reading only. Arranging happens on the standalone route, because the builder
 * wants the width of a page rather than the width of a panel's content area,
 * and because duplicating the grid script into a Livewire component is how the
 * two versions start to drift.
 */
class ReportPage extends Page
{
    protected static bool $shouldRegisterNavigation = false;

    protected static ?string $slug = null;

    public static function getSlug(?Panel $panel = null): string
    {
        $base = trim((string) config('reportshq.filament.slug', 'reportshq'), '/');

        return ($base === '' ? 'reportshq' : $base).'/{slug}';
    }

    /**
     * Whether this caller may see this report.
     *
     * Needed here even though the page is kept out of the navigation:
     * $shouldRegisterNavigation only hides the link, and the route stays
     * mounted, so without this anybody who guesses a slug reads the report.
     *
     * Filament's default is true for anybody the panel admits, and a panel
     * usually admits more people than a report should: an agent or a carrier
     * admin signing into the same panel could read a total covering every
     * carrier. The package cannot know which of an application's roles that
     * describes, so it asks the application — see ReportsHQPlugin::authorize().
     */
    public static function canAccess(): bool
    {
        return ReportsHQPlugin::allows();
    }

    public function getView(): string
    {
        return 'reportshq::filament.report';
    }

    /**
     * Named `reportSlug`, not `slug`.
     *
     * Filament already uses a static `$slug` for the page's own route, and a
     * public property of the same name is a fatal redeclaration rather than a
     * shadow, so the class will not even parse.
     */
    #[Locked]
    public ?string $reportSlug = null;

    private ?Report $cachedReport = null;

    public function mount(string $slug): void
    {
        $this->reportSlug = $slug;
        $this->cachedReport = null;
    }

    public function getTitle(): string
    {
        return $this->report()->name;
    }

    public function getViewData(): array
    {
        $report = $this->report();
        $from = $this->validDateParam(request()->query('from'));
        $to = $this->validDateParam(request()->query('to'));
        $rangeError = null;

        if ($from === false || $to === false) {
            $rangeError = 'Invalid date format. Showing the default range instead.';
            $from = null;
            $to = null;
        } elseif ($from !== null && $to !== null && $this->isRangeInverted($from, $to, $report->timezone)) {
            $rangeError = 'Start date must be on or before end date. Showing the default range instead.';
            $from = null;
            $to = null;
        }

        return [
            'report' => $report,
            'blocks' => app(Runner::class)->report($report->publishedBlocks(), $report->timezone, $from, $to),
            'from' => $from,
            'to' => $to,
            'rangeError' => $rangeError,
        ];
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

            return ! $start instanceof \DateTimeImmutable || ! $end instanceof \DateTimeImmutable || $start->setTimezone($utc) >= $end->setTimezone($utc);
        } catch (\Throwable) {
            return true;
        }
    }

    private function report(): Report
    {
        if ($this->cachedReport !== null && $this->cachedReport->slug === $this->reportSlug) {
            return $this->cachedReport;
        }

        $report = Report::query()->where('slug', $this->reportSlug)->first();

        if ($report === null) {
            throw new NotFoundHttpException("No report called '{$this->reportSlug}'.");
        }

        return $this->cachedReport = $report;
    }
}
