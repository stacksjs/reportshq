<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel;

/**
 * Getting events out of the application and into ReportsHQ.
 *
 * One rule governs every decision here: **the host application must never be
 * slower, or less available, because of analytics.** Nothing on the request
 * path waits for our HTTP call, nothing grows without a bound, and nothing
 * throws into somebody else's controller. A dropped event is a bad outcome; a
 * checkout page hanging on our endpoint is a catastrophic one, and the two are
 * not close enough to weigh carefully.
 *
 * PHP has no long-lived process to flush from, which is the real difference
 * from the Stacks SDK. A request ends and the buffer dies with it, so delivery
 * happens either on Laravel's `terminating` callback (after the response has
 * been sent to the browser, so the person is already looking at the page) or
 * through the queue when one is configured.
 *
 * The sender is injected. That keeps this class free of Illuminate and lets the
 * tests assert what would go over the wire without one.
 */
final class Transport
{
    /** @var array<int, array<string, mixed>> */
    private array $buffer = [];

    private int $head = 0;

    private bool $stopped = false;

    /** @var array{queued: int, sent: int, dropped: int, failed: int} */
    public array $stats = ['queued' => 0, 'sent' => 0, 'dropped' => 0, 'failed' => 0];

    /** @var callable(string, string, array<string, mixed>): int */
    private $sender;

    public function __construct(
        private Config $config,
        ?callable $sender = null,
    ) {
        // Defaults to the built-in sender so an application gets working
        // delivery without wiring anything; tests pass their own.
        $this->sender = $sender ?? Sender::default();
    }

    /**
     * Accept an event.
     *
     * Appends to an array and returns. Everything that can fail happens later.
     *
     * @param  array<string, mixed>  $event
     */
    public function track(array $event): void
    {
        if ($this->stopped || ! $this->config->enabled()) {
            return;
        }

        if (! Sampler::keep($event, $this->config->sampleRate)) {
            $this->stats['dropped']++;

            return;
        }

        if ($this->pending() >= $this->config->maxBufferSize) {
            // The oldest goes, not the newest, in O(1) via head cursor.
            unset($this->buffer[$this->head]);
            $this->head++;
            $this->stats['dropped']++;
        }

        if (! isset($event['occurred_at'])) {
            $event['occurred_at'] = gmdate('Y-m-d\TH:i:s\Z');
        }

        $this->buffer[] = $event;
        $this->stats['queued']++;
    }

    /**
     * Send everything buffered.
     *
     * Called from `terminating`, from the queued job, or directly in a console
     * command. Returns the number of events delivered, so a caller that wants
     * to log something has a number to log.
     */
    public function flush(): int
    {
        $batch = $this->take();

        if ($batch === []) {
            return 0;
        }

        return $this->deliverBatch($batch);
    }

    /**
     * Deliver an already-sampled batch of events without re-sampling.
     *
     * Used by the queued job `SendEvents` so events that already passed
     * `Sampler::keep()` on the web request are not sampled a second time.
     *
     * @param  array<int, array<string, mixed>>  $events
     */
    public function deliverBatch(array $events): int
    {
        if ($events === [] || ! $this->config->enabled()) {
            return 0;
        }

        $delivered = 0;
        $authRejected = false;

        foreach (array_chunk(array_values($events), $this->config->batchSize) as $chunk) {
            if ($authRejected) {
                $this->stats['failed'] += count($chunk);

                continue;
            }

            $status = $this->deliver($chunk);
            if ($status >= 200 && $status < 300) {
                $this->stats['sent'] += count($chunk);
                $delivered += count($chunk);
            } else {
                $this->stats['failed'] += count($chunk);
                if ($status === 401 || $status === 403) {
                    $authRejected = true;
                }
            }
        }

        return $delivered;
    }

    /** @param array<int, array<string, mixed>> $chunk */
    private function deliver(array $chunk): int
    {
        $body = ['events' => $chunk];
        $lastStatus = 0;

        for ($attempt = 1; $attempt <= $this->config->maxRetries; $attempt++) {
            $status = 0;

            try {
                $status = ($this->sender)($this->config->endpoint, $this->config->key, $body);
            } catch (\Throwable $error) {
                // Never rethrown. A failure to deliver analytics is not the
                // host application's problem to handle.
                $this->reportError($error->getMessage());
                $status = 0;
            }

            $lastStatus = $status;

            if ($status >= 200 && $status < 300) {
                return $status;
            }

            // 4xx means this batch is wrong and will be wrong every time: a bad
            // key, or events the server refuses. Retrying is a slower way to
            // fail. 429 is the exception, since it means later, not no.
            if ($status >= 400 && $status < 500 && $status !== 429) {
                $this->reportError("ReportsHQ refused a batch: {$status}");

                return $status;
            }

            if ($attempt < $this->config->maxRetries && $this->config->retryBaseMs > 0) {
                $baseUs = min(5_000_000, $this->config->retryBaseMs * 1000 * (2 ** ($attempt - 1)));
                $jitterUs = (int) ($baseUs * (mt_rand(0, 20) / 100));
                usleep(min(5_000_000, $baseUs + $jitterUs));
            }
        }

        $this->reportError('ReportsHQ did not accept a batch after '.$this->config->maxRetries.' attempts');

        return $lastStatus;
    }

    private function reportError(string $message): void
    {
        try {
            ($this->config->onError)($message);
        } catch (\Throwable) {
            // Never let an error handler crash the host application.
        }
    }

    /** Events waiting to be sent. */
    public function pending(): int
    {
        return count($this->buffer);
    }

    /** The buffered events, for the queued job to carry. */
    public function take(): array
    {
        $batch = array_values($this->buffer);
        $this->buffer = [];
        $this->head = 0;

        return $batch;
    }

    /** Stop accepting events. Used when a process is shutting down. */
    public function stop(): void
    {
        $this->stopped = true;
    }
}
