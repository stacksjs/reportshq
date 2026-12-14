<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Http;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Route;
use ReportsHQ\Laravel\Reports\Builder;
use ReportsHQ\Laravel\Reports\Export;
use ReportsHQ\Laravel\Reports\Report;
use ReportsHQ\Laravel\Reports\Runner;
use ReportsHQ\Laravel\Reports\Share;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * The reports, as JSON.
 *
 * The front end is stx, which runs on Bun and cannot be rendered from PHP, so
 * the UI is a built client and this is what it talks to. That split is worth
 * more than the server rendering it replaces: the charts, the grid and the
 * builder are then written once and used by anything that speaks HTTP, rather
 * than once in stx and again in Blade with a PHP port of the geometry in
 * between. The second version is always the one that drifts.
 *
 * Shapes here are the ones the stx components already expect: a block carries
 * `series`, `total` and `error`, because that is what a chart component reads,
 * and inventing a second shape for the same data would put a translation layer
 * in the one place this split exists to remove.
 */
final class ApiController
{
    public function index(): JsonResponse
    {
        return response()->json([
            'reports' => Report::query()->orderByDesc('updated_at')->get()
                ->map(fn (Report $report): array => $this->summary($report))->all(),
        ]);
    }

    public function show(Request $request, Runner $runner, string $slug): JsonResponse
    {
        $report = $this->find($slug);

        $from = $this->validDateParam($request->query('from'));
        if ($from === false) {
            return response()->json(['message' => 'Invalid from date parameter.'], 422);
        }

        $to = $this->validDateParam($request->query('to'));
        if ($to === false) {
            return response()->json(['message' => 'Invalid to date parameter.'], 422);
        }

        if ($from !== null && $to !== null && $this->isRangeInverted($from, $to, $report->timezone)) {
            return response()->json(['message' => "'from' must be earlier than 'to'."], 422);
        }

        return response()->json([
            'report' => $this->summary($report),
            'blocks' => $runner->report(
                $report->publishedBlocks(),
                $report->timezone,
                $from,
                $to,
            ),
        ]);
    }

    /**
     * The draft, for the builder.
     *
     * A separate endpoint rather than a flag on the one above, so a client
     * cannot ask for the draft by accident and show somebody's half arranged
     * grid on a shared link.
     */
    public function draft(Request $request, Runner $runner, string $slug): JsonResponse
    {
        $report = $this->find($slug);

        $from = $this->validDateParam($request->query('from'));
        if ($from === false) {
            return response()->json(['message' => 'Invalid from date parameter.'], 422);
        }
        $to = $this->validDateParam($request->query('to'));
        if ($to === false) {
            return response()->json(['message' => 'Invalid to date parameter.'], 422);
        }
        if ($from !== null && $to !== null && $this->isRangeInverted($from, $to, $report->timezone)) {
            return response()->json(['message' => "'from' must be earlier than 'to'."], 422);
        }

        return response()->json([
            'report' => $this->summary($report),
            'blocks' => $runner->report($report->blocks->map->toSnapshot()->all(), $report->timezone, $from, $to),
        ]);
    }

    public function download(Request $request, Runner $runner, string $slug, string $format): Response|JsonResponse
    {
        if (! in_array($format, ['csv', 'xlsx'], true)) {
            throw new NotFoundHttpException("Reports export as csv or xlsx, not '{$format}'.");
        }

        $report = $this->find($slug);
        $from = $this->validDateParam($request->query('from'));
        if ($from === false) {
            return response()->json(['message' => 'Invalid from date parameter.'], 422);
        }
        $to = $this->validDateParam($request->query('to'));
        if ($to === false) {
            return response()->json(['message' => 'Invalid to date parameter.'], 422);
        }
        if ($from !== null && $to !== null && $this->isRangeInverted($from, $to, $report->timezone)) {
            return response()->json(['message' => "'from' must be earlier than 'to'."], 422);
        }

        $blocks = $runner->report($report->publishedBlocks(), $report->timezone, $from, $to);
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

    /**
     * What the builder may offer, from the registry.
     *
     * The same allowlist the compiler reads, so a panel cannot suggest a field
     * the query would then be refused for using.
     */
    public function schema(Builder $builder): JsonResponse
    {
        return response()->json($builder->choices());
    }

    public function shares(string $slug): JsonResponse
    {
        return response()->json([
            'shares' => $this->find($slug)->shares()->get()
                ->map(fn (Share $share): array => $this->shareSummary($share))->all(),
        ]);
    }

    public function createShare(Request $request, string $slug): JsonResponse
    {
        $report = $this->find($slug);

        if ($report->publishedRevisionBlocks() === null) {
            return response()->json(['message' => 'Publish this report before creating a share link.'], 422);
        }

        $expires = $request->input('expires_in_days');
        $expiresAt = null;
        if ($expires !== null && $expires !== '') {
            $days = filter_var($expires, FILTER_VALIDATE_INT);
            if ($days === false || $days < 1 || $days > 3650) {
                return response()->json(['message' => 'expires_in_days must be an integer between 1 and 3650.'], 422);
            }
            $expiresAt = now()->addDays($days);
        }

        $rawLabel = $request->input('label');
        $label = is_string($rawLabel) ? mb_substr(trim($rawLabel), 0, 255) : null;
        if ($label === '') {
            $label = null;
        }

        $share = Share::create([
            'report_id' => $report->id,
            'token' => Share::newToken(),
            'label' => $label,
            'created_by' => $request->user()?->getAuthIdentifier() === null
                ? null
                : (string) $request->user()->getAuthIdentifier(),
            'expires_at' => $expiresAt,
        ]);

        // The token is returned exactly once, here, because this is the moment
        // the link is copied. Afterwards the list shows only its shape.
        return response()->json([
            'share' => $this->shareSummary($share) + [
                'token' => $share->token,
                'url' => Route::has('reportshq.shared') ? route('reportshq.shared', $share->token) : null,
            ],
        ], 201);
    }

    public function revokeShare(string $slug, int $share): JsonResponse
    {
        $found = $this->find($slug)->shares()->whereKey($share)->first();

        if ($found === null) {
            throw new NotFoundHttpException('No such link on this report.');
        }

        // Kept rather than deleted, so the list can say a link was turned off
        // and when. A row that vanishes leaves somebody wondering whether they
        // imagined creating it.
        $found->forceFill(['revoked_at' => now()])->save();

        return response()->json(['revoked' => true]);
    }

    /** @return array<string, mixed> */
    private function summary(Report $report): array
    {
        return [
            'id' => $report->id,
            'name' => $report->name,
            'slug' => $report->slug,
            'description' => $report->description,
            'status' => $report->status,
            'timezone' => $report->timezone,
            'published_at' => $report->published_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private function shareSummary(Share $share): array
    {
        return [
            'id' => $share->id,
            'label' => $share->label,
            // Never the whole token in a list. It is the credential, and a
            // screenshot of the sharing panel should not be one.
            'token_hint' => substr((string) $share->token, 0, 6).'...',
            'live' => $share->isLive(),
            'views' => $share->views,
            'expires_at' => $share->expires_at?->toIso8601String(),
            'revoked_at' => $share->revoked_at?->toIso8601String(),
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

            if (! $start instanceof \DateTimeImmutable || ! $end instanceof \DateTimeImmutable) {
                return true;
            }

            return $start->setTimezone($utc) >= $end->setTimezone($utc);
        } catch (\Throwable) {
            return true;
        }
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
