<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Reports;

use Illuminate\Database\ConnectionInterface;
use ReportsHQ\Laravel\Query\Compiler;
use ReportsHQ\Laravel\Query\DatePreset;
use ReportsHQ\Laravel\Query\Dialect;
use ReportsHQ\Laravel\Query\Filter;
use ReportsHQ\Laravel\Query\Query;
use ReportsHQ\Laravel\Semantic\GrainMismatch;
use ReportsHQ\Laravel\Semantic\Measure;
use ReportsHQ\Laravel\Semantic\Registry;

/**
 * A stored block, as numbers.
 *
 * The one place the pure half meets a database. Everything below it is names
 * and strings; everything above it draws pictures. Keeping the seam here is
 * what let the compiler be tested without a connection and the registry
 * without either.
 *
 * A block that cannot run does not stop the report. Its result carries the
 * message instead, and the viewer draws that message on the tile, because one
 * misconfigured block among eight is a bad tile rather than a blank page. The
 * message is written for the person reading it: a grain refusal explains which
 * two grains disagree and what to use instead.
 */
final class Runner
{
    public function __construct(
        private readonly Registry $registry,
        private readonly ConnectionInterface $connection,
        private readonly ?Dialect $dialect = null,
    ) {}

    /**
     * Run every block of a report.
     *
     * @param  list<array<string, mixed>>  $blocks
     * @param  array<string, mixed>  $reportFilters
     * @return list<array<string, mixed>>
     */
    public function report(
        array $blocks,
        string $timezone = 'UTC',
        ?string $from = null,
        ?string $to = null,
        array $reportFilters = [],
        ?string $preset = null,
    ): array {
        if ($from === null && $to === null && $preset !== null && DatePreset::isValid($preset)) {
            $resolved = DatePreset::resolve($preset, $timezone);
            $from = $resolved['from'];
            $to = $resolved['to'];
        }

        $results = [];

        foreach ($blocks as $block) {
            $results[] = $this->block($block, $timezone, $from, $to, $reportFilters);
        }

        return $results;
    }

    /**
     * Run one block, or explain why it did not run.
     *
     * @param  array<string, mixed>  $block
     * @param  array<string, mixed>  $reportFilters
     * @return array<string, mixed>
     */
    public function block(
        array $block,
        string $timezone = 'UTC',
        ?string $from = null,
        ?string $to = null,
        array $reportFilters = [],
    ): array {
        $rendered = $block + ['error' => null, 'series' => [], 'total' => null];

        if (($block['kind'] ?? null) === 'note') {
            return $rendered;
        }

        $config = is_array($block['query'] ?? null) ? $block['query'] : [];
        $modelKey = is_string($config['model'] ?? null) ? trim($config['model']) : '';
        $measureKey = is_string($config['measure'] ?? null) ? trim($config['measure']) : '';
        if ($modelKey === '' || $measureKey === '') {
            return $rendered;
        }

        // Fan out dashboard-level reportFilters only for dimensions declared on this model.
        $modelDef = $this->registry->model($modelKey);
        if ($reportFilters !== [] && $modelDef !== null) {
            $existingFilters = is_array($config['filters'] ?? null) ? $config['filters'] : [];
            foreach ($reportFilters as $fKey => $fVal) {
                if (! is_string($fKey) || $fVal === null || $fVal === '' || $modelDef->dimension($fKey) === null) {
                    continue;
                }
                if (is_array($fVal)) {
                    $clean = array_values(array_filter($fVal, static fn (mixed $v): bool => $v !== null && $v !== ''));
                    if ($clean !== []) {
                        $existingFilters[] = ['model' => $modelKey, 'field' => $fKey, 'operator' => 'in', 'value' => $clean];
                    }
                } else {
                    $existingFilters[] = ['model' => $modelKey, 'field' => $fKey, 'operator' => 'is', 'value' => $fVal];
                }
            }
            $config['filters'] = $existingFilters;
            $block['query'] = $config;
        }

        if ($from === null && $to === null && is_string($config['preset'] ?? null) && DatePreset::isValid($config['preset']) && empty($config['from']) && empty($config['to'])) {
            $resolved = DatePreset::resolve($config['preset'], $timezone);
            $config['from'] = $resolved['from'];
            $config['to'] = $resolved['to'];
            $block['query'] = $config;
        }

        try {
            $query = $this->queryFor($block, $timezone, $from, $to);
            $compiler = new Compiler($this->registry, $this->dialect ?? $this->dialectForConnection());
            $compiled = $compiler->compile($query);
            $rows = $this->connection->select($compiled->sql, $compiled->bindings);
            $measure = $this->measureFor($block);
            $aggregate = $measure?->aggregate ?? 'sum';
            $cast = $this->castForMeasure($measure);

            if ($query->grain !== null) {
                $rendered['grain'] = $query->grain;
            }

            $series = $this->shape($rows, $cast, $aggregate, $query->grain !== null);

            // When the primary query is already ungrouped (no dimension, no grain),
            // its single row is the exact headline total, skipping a redundant SQL round-trip.
            if ($query->dimension === null && $query->grain === null) {
                if ($rows === []) {
                    $rendered['total'] = null;
                } else {
                    $value = ((array) $rows[0])['value'] ?? null;
                    $rendered['total'] = $value === null ? null : $this->cast($value, $cast);
                }
            } else {
                $rendered['total'] = $this->total($block, $timezone, $from, $to);
            }

            // `count_distinct` over multiple time buckets cannot be summed from daily buckets.
            if ($aggregate === 'count_distinct' && $query->grain !== null) {
                if ($query->dimension === null && isset($series[0])) {
                    $series[0]['total'] = $rendered['total'] ?? 0;
                } elseif ($query->dimension !== null) {
                    $perSeriesTotals = $this->seriesTotals($block, $timezone, $from, $to, $cast);
                    foreach ($series as $idx => $entry) {
                        $internalKey = (string) ($entry['__internalKey'] ?? $entry['key']);
                        if (array_key_exists($internalKey, $perSeriesTotals)) {
                            $series[$idx]['total'] = $perSeriesTotals[$internalKey];
                        }
                    }
                }
            }

            foreach ($series as $idx => $entry) {
                unset($series[$idx]['__internalKey']);
            }

            if ($query->grain === 'day_of_week') {
                $days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
                foreach ($series as $idx => $entry) {
                    foreach ($entry['points'] as $pIdx => $pt) {
                        $num = is_numeric($pt['t']) ? (int) $pt['t'] : 0;
                        if ($num >= 1 && $num <= 7) {
                            $series[$idx]['points'][$pIdx]['t'] = $days[$num - 1];
                        }
                    }
                }
            }

            if (($config['cumulative'] ?? false) === true) {
                foreach ($series as $idx => $entry) {
                    $running = 0.0;
                    foreach ($entry['points'] as $pIdx => $pt) {
                        $running += (float) $pt['value'];
                        $series[$idx]['points'][$pIdx]['value'] = $cast === 'int' ? (int) round($running) : $running;
                    }
                    $series[$idx]['total'] = $cast === 'int' ? (int) round($running) : $running;
                }
                if (count($series) === 1) {
                    $rendered['total'] = $series[0]['total'];
                }
            }

            if (isset($config['rollingWindow']) && is_numeric($config['rollingWindow']) && (int) $config['rollingWindow'] >= 2) {
                $win = max(2, min(90, (int) $config['rollingWindow']));
                foreach ($series as $idx => $entry) {
                    $vals = array_map(static fn (array $pt): float => (float) $pt['value'], $entry['points']);
                    foreach ($entry['points'] as $pIdx => $pt) {
                        $start = max(0, $pIdx - $win + 1);
                        $sum = 0.0;
                        for ($k = $start; $k <= $pIdx; $k++) {
                            $sum += $vals[$k];
                        }
                        $series[$idx]['points'][$pIdx]['value'] = $sum / ($pIdx - $start + 1);
                    }
                }
            }

            $rendered['series'] = $series;

            if (($config['compare'] ?? false) === true && $query->from !== null && $query->to !== null) {
                $rendered['comparison'] = $this->comparePreviousPeriod(
                    $block,
                    $timezone,
                    $query->from,
                    $query->to,
                    $rendered['total'],
                    $aggregate,
                );
            }
        } catch (GrainMismatch|\InvalidArgumentException $error) {
            // Refusals a person can act on without knowing SQL: pass through verbatim.
            $rendered['error'] = $error->getMessage();
        } catch (\Throwable $error) {
            // Everything else is ours. Log internally and keep raw driver messages
            // out of the rendered block payload so SQL/schema details never leak.
            error_log('[reportshq] block failed: '.$error->getMessage());
            $rendered['error'] = 'This block could not be calculated.';
        }

        return $rendered;
    }

    /**
     * The headline number, asked over the whole range.
     *
     * Its own query with no grain, deliberately, and this is the lesson the
     * events engine paid for twice. `avg` folded from daily buckets is a mean
     * of daily means, which weights a Tuesday with one order like a Saturday
     * with forty. `count_distinct` folded is daily distinct counts added up,
     * so a customer who ordered on five days counts five times: a real report
     * read 97 buying customers for 40 real ones.
     *
     * A second query rather than arithmetic on the first, because for those
     * two measures there is no arithmetic on the first that gets there.
     *
     * @param  array<string, mixed>  $block
     */
    private function total(array $block, string $timezone, ?string $from, ?string $to): float|int|null
    {
        $query = $this->queryFor($block, $timezone, $from, $to, headline: true);
        $compiled = (new Compiler($this->registry, $this->dialect ?? $this->dialectForConnection()))->compile($query);
        $rows = $this->connection->select($compiled->sql, $compiled->bindings);

        if ($rows === []) {
            return null;
        }

        $value = ((array) $rows[0])['value'] ?? null;

        return $value === null ? null : $this->cast($value, $this->castForMeasure($this->measureFor($block)));
    }

    /**
     * Per-series totals over the whole range (no time grain) for non-additive
     * aggregates such as `count_distinct` when both time and dimension are set.
     *
     * @param  array<string, mixed>  $block
     * @return array<string, float|int|null>
     */
    private function seriesTotals(array $block, string $timezone, ?string $from, ?string $to, string $cast): array
    {
        $query = $this->queryFor($block, $timezone, $from, $to, dropGrain: true);
        $compiled = (new Compiler($this->registry, $this->dialect ?? $this->dialectForConnection()))->compile($query);
        $rows = $this->connection->select($compiled->sql, $compiled->bindings);
        $totals = [];

        foreach ($rows as $row) {
            $row = (array) $row;
            [$internalKey] = $this->seriesKeyPair($row);
            $raw = $row['value'] ?? null;
            $value = $raw === null ? null : $this->cast($raw, $cast);
            if (! array_key_exists($internalKey, $totals) || $value !== null) {
                $totals[$internalKey] = $value;
            }
        }

        return $totals;
    }

    /**
     * Compute the prior-period percentage change when `compare` is enabled.
     *
     * @param  array<string, mixed>  $block
     * @return array{change: float|null}
     */
    private function comparePreviousPeriod(
        array $block,
        string $timezone,
        string $from,
        string $to,
        float|int|null $currentTotal,
        string $aggregate,
    ): array {
        try {
            $utc = new \DateTimeZone('UTC');
            try {
                $zone = new \DateTimeZone($timezone !== '' ? $timezone : 'UTC');
            } catch (\Throwable) {
                $zone = $utc;
            }

            $fromDt = preg_match('/^\d{4}-\d{2}-\d{2}\z/', $from) === 1
                ? \DateTimeImmutable::createFromFormat('!Y-m-d', $from, $zone)
                : new \DateTimeImmutable($from, $utc);
            $toDt = preg_match('/^\d{4}-\d{2}-\d{2}\z/', $to) === 1
                ? \DateTimeImmutable::createFromFormat('!Y-m-d', $to, $zone)?->modify('+1 day')
                : new \DateTimeImmutable($to, $utc);

            if (! $fromDt instanceof \DateTimeImmutable || ! $toDt instanceof \DateTimeImmutable) {
                return ['change' => null];
            }

            $fromUtc = $fromDt->setTimezone($utc);
            $toUtc = $toDt->setTimezone($utc);
            $spanSeconds = $toUtc->getTimestamp() - $fromUtc->getTimestamp();
            if ($spanSeconds <= 0) {
                return ['change' => null];
            }

            $prevFromUtc = $fromUtc->modify("-{$spanSeconds} seconds");
            $prevYear = (int) $prevFromUtc->format('Y');
            if ($prevYear < 1 || $prevYear > 9999) {
                return ['change' => null];
            }

            $prevTotal = $this->total(
                $block,
                $timezone,
                $prevFromUtc->format('Y-m-d\TH:i:s\Z'),
                $fromUtc->format('Y-m-d\TH:i:s\Z'),
            );

            if ($prevTotal === null || (float) $prevTotal === 0.0) {
                return ['change' => null];
            }

            if ($currentTotal === null && in_array($aggregate, ['avg', 'min', 'max'], true)) {
                return ['change' => null];
            }

            $cur = (float) ($currentTotal ?? 0);

            return ['change' => ($cur - (float) $prevTotal) / abs((float) $prevTotal)];
        } catch (\Throwable) {
            return ['change' => null];
        }
    }

    /**
     * @param  array<string, mixed>  $block
     */
    private function queryFor(
        array $block,
        string $timezone,
        ?string $from,
        ?string $to,
        bool $headline = false,
        bool $dropGrain = false,
    ): Query {
        $config = is_array($block['query'] ?? null) ? $block['query'] : [];

        $filters = [];

        $measureModel = is_string($config['model'] ?? null) ? trim($config['model']) : '';

        foreach ($config['filters'] ?? [] as $filter) {
            if (! is_array($filter)) {
                throw new GrainMismatch('Every filter must be an object with model, field, and operator.');
            }

            $rawValue = $filter['value'] ?? null;
            if ($rawValue !== null && ! is_scalar($rawValue) && ! is_array($rawValue)) {
                throw new GrainMismatch('Filter values must be strings, numbers, booleans, lists, or null.');
            }

            $filterModel = is_string($filter['model'] ?? null) && trim($filter['model']) !== ''
                ? trim($filter['model'])
                : $measureModel;
            $filterField = is_string($filter['field'] ?? null)
                ? trim($filter['field'])
                : (is_string($filter['key'] ?? null) ? trim($filter['key']) : '');
            $filterOp = is_string($filter['operator'] ?? null)
                ? trim($filter['operator'])
                : (is_string($filter['op'] ?? null) ? trim($filter['op']) : 'is');
            $filterRelation = is_string($filter['relation'] ?? null) && trim($filter['relation']) !== ''
                ? trim($filter['relation'])
                : null;
            if ($filterModel === '' || $filterField === '') {
                throw new GrainMismatch('Every filter must name a model and field.');
            }

            $filters[] = new Filter(
                model: $filterModel,
                dimension: $filterField,
                operator: $filterOp,
                value: $rawValue,
                relation: $filterRelation,
            );
        }

        $time = $this->normalizeRef($config['time'] ?? null);
        $dimension = $this->normalizeRef($config['dimension'] ?? null);
        $hasRangeOverride = ($from !== null && trim($from) !== '') || ($to !== null && trim($to) !== '');
        if ($hasRangeOverride) {
            // Replace both bounds cleanly when a report-level override is supplied
            // so an open-ended override never mixes with a stale stored bound.
            $rawFrom = $from !== null && trim($from) !== '' ? trim($from) : null;
            $rawTo = $to !== null && trim($to) !== '' ? trim($to) : null;
        } else {
            $rawFrom = isset($config['from']) && is_string($config['from']) && trim($config['from']) !== '' ? trim($config['from']) : null;
            $rawTo = isset($config['to']) && is_string($config['to']) && trim($config['to']) !== '' ? trim($config['to']) : null;
        }

        // If a date range is requested on a KPI/summary tile with no explicit `time`
        // dimension, fall back to the model's first temporal dimension (skipping
        // the range cleanly for timeless models).
        if ($time === null && ($rawFrom !== null || $rawTo !== null)) {
            $time = $this->defaultTimeRef($measureModel);
        }

        $resolvedFrom = $time !== null ? $rawFrom : null;
        $resolvedTo = $time !== null ? $rawTo : null;
        $rawGrain = isset($config['grain']) && is_string($config['grain']) && trim($config['grain']) !== ''
            ? trim($config['grain'])
            : null;
        $rawLimit = isset($config['limit']) && is_numeric($config['limit']) ? (int) $config['limit'] : 0;

        return new Query(
            measureModel: $measureModel,
            measure: is_string($config['measure'] ?? null) ? trim($config['measure']) : '',
            // A headline is one number: no split and no bucket, whatever the
            // chart above it is drawn with. Gate grain on having a time column too.
            dimension: $headline ? null : $dimension,
            time: $time,
            grain: ($headline || $dropGrain || $time === null) ? null : $rawGrain,
            from: $resolvedFrom,
            to: $resolvedTo,
            filters: $filters,
            limit: ($headline || $dropGrain) ? 0 : max(0, $rawLimit),
            timezone: $timezone,
        );
    }

    /**
     * Find the model's first declared temporal dimension so KPI tiles honor
     * report-level date ranges without requiring explicit `query.time`.
     *
     * @return array{model: string, key: string}|null
     */
    private function defaultTimeRef(string $modelKey): ?array
    {
        $model = $this->registry->model($modelKey);
        if ($model === null) {
            return null;
        }

        foreach ($model->dimensions as $dimension) {
            if ($dimension->isTemporal()) {
                return ['model' => $model->key, 'key' => $dimension->key];
            }
        }

        return null;
    }

    /**
     * Validate a `{ model: string, key: string, relation?: string }` dimension/time reference.
     *
     * @return array{model: string, key: string, relation?: string}|null
     */
    private function normalizeRef(mixed $value): ?array
    {
        if (! is_array($value)) {
            return null;
        }

        $model = is_string($value['model'] ?? null) ? trim($value['model']) : '';
        $key = is_string($value['key'] ?? null) ? trim($value['key']) : '';
        $relation = is_string($value['relation'] ?? null) && trim($value['relation']) !== ''
            ? trim($value['relation'])
            : null;

        if ($model === '' || $key === '') {
            return null;
        }

        $ref = ['model' => $model, 'key' => $key];
        if ($relation !== null) {
            $ref['relation'] = $relation;
        }

        return $ref;
    }

    /**
     * @param  array<string, mixed>  $block
     */
    private function measureFor(array $block): ?Measure
    {
        $config = is_array($block['query'] ?? null) ? $block['query'] : [];
        $modelKey = is_string($config['model'] ?? null) ? trim($config['model']) : '';
        $measureKey = is_string($config['measure'] ?? null) ? trim($config['measure']) : '';
        $model = $this->registry->model($modelKey);

        return $model?->measure($measureKey);
    }

    private function castForMeasure(?Measure $measure): string
    {
        return match ($measure?->aggregate) {
            'count', 'count_distinct' => 'int',
            default => 'float',
        };
    }

    private function cast(mixed $value, string $as): float|int
    {
        return $as === 'int' ? (int) $value : (float) $value;
    }

    /**
     * Rows into series, the shape every chart component expects.
     *
     * Uses distinct internal keys for SQL NULL vs empty string vs literal `(none)`
     * so they never collide, aligns sparse multi-series time buckets onto the
     * sorted union of buckets so points never shift onto wrong dates, and sets
     * `t` to the formatted series label on dimension-only queries so single-category
     * bar charts render their axis label.
     *
     * @param  list<mixed>  $rows
     * @return list<array{key: string, total: float|int|null, points: list<array{t: string|null, value: float|int|null}>, __internalKey?: string}>
     */
    private function shape(array $rows, string $cast = 'float', string $aggregate = 'sum', bool $hasGrain = false): array
    {
        $series = [];
        $weights = [];
        $allBuckets = [];

        foreach ($rows as $row) {
            $row = (array) $row;
            [$internalKey, $displayKey] = $this->seriesKeyPair($row);

            $rawValue = $row['value'] ?? null;
            $value = $rawValue === null ? null : $this->cast($rawValue, $cast);
            $weight = array_key_exists('weight', $row) && is_numeric($row['weight'])
                ? max(0, (int) $row['weight'])
                : ($value === null ? 0 : 1);

            $bucket = null;
            if (array_key_exists('bucket', $row)) {
                $rawBucket = $row['bucket'];
                $bucket = ($rawBucket === null || (string) $rawBucket === '') ? '(none)' : (string) $rawBucket;
                $allBuckets[$bucket] = true;
            } elseif (! $hasGrain && array_key_exists('series', $row)) {
                $bucket = $displayKey;
            }

            $series[$internalKey] ??= ['key' => $displayKey, 'total' => null, 'points' => [], '__internalKey' => $internalKey];
            $weights[$internalKey] ??= ['sum' => 0.0, 'weight' => 0];

            if ($value !== null) {
                if ($aggregate === 'min') {
                    $series[$internalKey]['total'] = $series[$internalKey]['total'] === null
                        ? $value
                        : min($series[$internalKey]['total'], $value);
                } elseif ($aggregate === 'max') {
                    $series[$internalKey]['total'] = $series[$internalKey]['total'] === null
                        ? $value
                        : max($series[$internalKey]['total'], $value);
                } elseif ($aggregate === 'avg') {
                    if ($weight > 0) {
                        $weights[$internalKey]['sum'] += ((float) $value) * $weight;
                        $weights[$internalKey]['weight'] += $weight;
                        $series[$internalKey]['total'] = $weights[$internalKey]['sum'] / $weights[$internalKey]['weight'];
                    }
                } else {
                    $prev = $series[$internalKey]['total'] ?? ($cast === 'int' ? 0 : 0.0);
                    $series[$internalKey]['total'] = $prev + $value;
                }
            }

            $series[$internalKey]['points'][] = [
                't' => $bucket,
                'value' => $value,
            ];
        }

        // Align sparse multi-series time queries onto the sorted union of buckets
        // so every series has one point per date at the matching index.
        if ($hasGrain && count($series) > 1 && $allBuckets !== []) {
            $sortedBuckets = array_keys($allBuckets);
            sort($sortedBuckets, SORT_STRING);
            $fillValue = in_array($aggregate, ['avg', 'min', 'max'], true)
                ? null
                : ($cast === 'int' ? 0 : 0.0);

            foreach ($series as $internalKey => $entry) {
                $byBucket = [];
                foreach ($entry['points'] as $pt) {
                    if ($pt['t'] !== null) {
                        $byBucket[$pt['t']] = $pt['value'];
                    }
                }
                $aligned = [];
                foreach ($sortedBuckets as $bucket) {
                    $aligned[] = [
                        't' => $bucket,
                        'value' => array_key_exists($bucket, $byBucket) ? $byBucket[$bucket] : $fillValue,
                    ];
                }
                $series[$internalKey]['points'] = $aligned;
            }
        }

        return array_values($series);
    }

    /**
     * Produce `[internalKey, displayLabel]` so SQL NULL, empty string, and
     * literal `'(none)'` remain distinct groups internally while displaying cleanly.
     *
     * @param  array<string, mixed>  $row
     * @return array{0: string, 1: string}
     */
    private function seriesKeyPair(array $row): array
    {
        if (! array_key_exists('series', $row)) {
            return ['total', 'total'];
        }

        $raw = $row['series'];
        if ($raw === null) {
            return ["\0__null__", '(none)'];
        }
        if (is_bool($raw)) {
            $label = $raw ? 'true' : 'false';

            return [$label, $label];
        }

        $text = (string) $raw;
        if ($text === '') {
            return ["\0__empty__", '(none)'];
        }

        return ["\0v:".$text, $text];
    }

    private function dialectForConnection(): Dialect
    {
        return Dialect::for($this->connection->getDriverName());
    }
}
