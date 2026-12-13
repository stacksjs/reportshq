<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel;

use Illuminate\Support\Facades\Http;

/**
 * The HTTP call itself.
 *
 * Separated so the transport can be tested without a network, and so the
 * package depends on Laravel's HTTP client when it is there without requiring
 * it when it is not. A console script or a test harness gets a working sender
 * with no framework at all.
 */
final class Sender
{
    /**
     * The sender an application gets by default.
     *
     * Laravel's HTTP client when available, since an application will already
     * have its logging, timeouts and fakes wired through it. A plain stream
     * context otherwise, which is enough to deliver a JSON body and read a
     * status code.
     *
     * @return callable(string, string, array<string, mixed>): int
     */
    public static function default(): callable
    {
        if (class_exists(Http::class) && Http::getFacadeRoot() !== null) {
            return static function (string $endpoint, string $key, array $body): int {
                $scheme = strtolower((string) parse_url($endpoint, PHP_URL_SCHEME));
                if (! in_array($scheme, ['http', 'https'], true)) {
                    return 0;
                }

                $safeKey = preg_replace('/[\r\n\0]+/', '', $key) ?? '';
                $response = Http::withHeaders([
                    'X-ReportsHQ-Key' => $safeKey,
                    'Content-Type' => 'application/json',
                ])->withoutRedirecting()->timeout(5)->post($endpoint, $body);

                return $response->status();
            };
        }

        return self::stream();
    }

    /**
     * A dependency-free sender.
     *
     * @return callable(string, string, array<string, mixed>): int
     */
    public static function stream(): callable
    {
        return static function (string $endpoint, string $key, array $body): int {
            $scheme = strtolower((string) parse_url($endpoint, PHP_URL_SCHEME));
            if (! in_array($scheme, ['http', 'https'], true)) {
                return 0;
            }

            $payload = json_encode($body, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
            if (! is_string($payload)) {
                return 0;
            }

            $safeKey = preg_replace('/[\r\n\0]+/', '', $key) ?? '';
            $context = stream_context_create([
                'http' => [
                    'method' => 'POST',
                    'header' => "Content-Type: application/json\r\nX-ReportsHQ-Key: {$safeKey}\r\n",
                    'content' => $payload,
                    'timeout' => 5,
                    // Never forward X-ReportsHQ-Key across HTTP redirects.
                    'follow_location' => 0,
                    // Read the body on a 4xx rather than emitting a warning and
                    // returning false, so the status code is available to
                    // decide whether retrying is worth it.
                    'ignore_errors' => true,
                ],
            ]);

            $result = @file_get_contents($endpoint, false, $context);

            if ($result === false && ! isset($http_response_header)) {
                return 0;
            }

            // Scan in reverse so redirects return the final HTTP status code.
            foreach (array_reverse($http_response_header ?? []) as $header) {
                if (preg_match('#^HTTP/\S+\s+(\d{3})#', $header, $matches) === 1) {
                    return (int) $matches[1];
                }
            }

            return 0;
        };
    }
}
