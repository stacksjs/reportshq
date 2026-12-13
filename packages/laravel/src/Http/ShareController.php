<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Http;

use Illuminate\Http\Response;
use ReportsHQ\Laravel\Reports\Runner;
use ReportsHQ\Laravel\Reports\Share;

/**
 * A shared report, read by somebody with no account.
 *
 * The only surface in the package that is deliberately unauthenticated, which
 * is why it is its own controller and its own route group: the middleware an
 * application puts in front of the rest must not apply here, and having them
 * share a group is how a share link ends up behind a login and nobody notices
 * until a customer says the link does not work.
 *
 * The published snapshot only. A share link is given to somebody outside, and
 * showing them a draft somebody is in the middle of arranging is the one thing
 * it must never do.
 */
final class ShareController
{
    private const SECURITY_HEADERS = [
        'Referrer-Policy' => 'no-referrer',
        'X-Robots-Tag' => 'noindex, nofollow',
        'Cache-Control' => 'no-store, private',
        'X-Content-Type-Options' => 'nosniff',
        'X-Frame-Options' => 'DENY',
        'Content-Security-Policy' => "frame-ancestors 'none'",
    ];

    public function show(Runner $runner, string $token): Response
    {
        // Reject malformed tokens before hitting the database, and verify exact
        // case-sensitive token equality with hash_equals() (guards case-insensitive MySQL collations).
        $share = preg_match('/^[0-9a-f]{64}\z/', $token) === 1
            ? Share::query()->where('token', $token)->first()
            : null;

        // One uniform 404 page for unknown, revoked, or expired tokens so
        // callers cannot distinguish expired valid tokens from random guesses.
        if ($share === null || ! hash_equals((string) $share->token, $token) || ! $share->isLive()) {
            return response()
                ->view('reportshq::share-gone', ['reason' => 'This link is not available.'], 404)
                ->withHeaders(self::SECURITY_HEADERS);
        }

        $report = $share->report;
        $publishedBlocks = $report?->publishedRevisionBlocks();

        if ($report === null || $publishedBlocks === null) {
            return response()
                ->view('reportshq::share-gone', ['reason' => 'This link is not available.'], 404)
                ->withHeaders(self::SECURITY_HEADERS);
        }

        // Atomic increment so concurrent opens never lose counts.
        $share->increment('views', 1, ['last_viewed_at' => now()]);

        return response()
            ->view('reportshq::share', [
                'report' => $report,
                'blocks' => $runner->report($publishedBlocks, $report->timezone),
            ], 200)
            ->withHeaders(self::SECURITY_HEADERS);
    }
}
