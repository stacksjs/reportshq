<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Reports;

use Illuminate\Database\ConnectionInterface;
use ReportsHQ\Laravel\Query\Compiler;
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
     * @return list<array<string, mixed>>
     */
    public function report(array $blocks, string $timezone = 'UTC', ?string $from = null, ?string $to = null): array
    {
        $results = [];

        foreach ($blocks as $block) {
            $results[] = $this->block($block, $timezone, $from, $to);
        }

        return $results;
    }

    /**
     * Run one block, or explain why it did not run.
     *
     * @param  array<string, mixed>  $block
     * @return array<string, mixed>
     */
    public function block(array $block, string $timezone = 'UTC', ?string $from = null, ?string $to = null): array
    {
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

            $series = $this->shape($rows, $cast, $aggregate);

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
                        if (array_key_exists($entry['key'], $perSeriesTotals)) {
                            $series[$idx]['total'] = $perSeriesTotals[$entry['key']];
                        }
                    }
                }
            }

            $rendered['series'] = $series;
        } catch (GrainMismatch $error) {
            // The one error a person can act on without knowing any SQL, and
            // the message is already written for them, so it is passed through
            // rather than reworded.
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
            $key = array_key_exists('series', $row) ? (string) ($row['series'] ?? '') : 'total';
            if ($key === '') {
                $key = '(none)';
            }
            $raw = $row['value'] ?? null;
            $totals[$key] = $raw === null ? null : $this->cast($raw, $cast);
        }

        return $totals;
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

        foreach ($config['filters'] ?? [] as $filter) {
            if (! is_array($filter)) {
                continue;
            }

            $rawValue = $filter['value'] ?? null;
            if ($rawValue !== null && ! is_scalar($rawValue)) {
                continue;
            }

            $filterModel = is_string($filter['model'] ?? null) ? trim($filter['model']) : '';
            $filterField = is_string($filter['field'] ?? null) ? trim($filter['field']) : '';
            $filterOp = is_string($filter['operator'] ?? null) ? trim($filter['operator']) : 'is';
            if ($filterModel === '' || $filterField === '') {
                continue;
            }

            $filters[] = new Filter(
                model: $filterModel,
                dimension: $filterField,
                operator: $filterOp,
                value: $rawValue,
            );
        }

        $time = $this->normalizeRef($config['time'] ?? null);
        $dimension = $this->normalizeRef($config['dimension'] ?? null);
        $rawFrom = $from ?? (isset($config['from']) && is_string($config['from']) ? $config['from'] : null);
        $rawTo = $to ?? (isset($config['to']) && is_string($config['to']) ? $config['to'] : null);
        $resolvedFrom = $time !== null && is_string($rawFrom) && trim($rawFrom) !== '' ? trim($rawFrom) : null;
        $resolvedTo = $time !== null && is_string($rawTo) && trim($rawTo) !== '' ? trim($rawTo) : null;
        $rawGrain = isset($config['grain']) && is_string($config['grain']) && trim($config['grain']) !== ''
            ? trim($config['grain'])
            : null;
        $rawLimit = isset($config['limit']) && is_numeric($config['limit']) ? (int) $config['limit'] : 0;

        return new Query(
            measureModel: is_string($config['model'] ?? null) ? trim($config['model']) : '',
            measure: is_string($config['measure'] ?? null) ? trim($config['measure']) : '',
            // A headline is one number: no split and no bucket, whatever the
            // chart above it is drawn with.
            dimension: $headline ? null : $dimension,
            time: $time,
            grain: ($headline || $dropGrain) ? null : $rawGrain,
            from: $resolvedFrom,
            to: $resolvedTo,
            filters: $filters,
            limit: ($headline || $dropGrain) ? 0 : max(0, $rawLimit),
            timezone: $timezone,
        );
    }

    /**
     * Validate a `{ model: string, key: string }` dimension/time reference.
     *
     * @return array{model: string, key: string}|null
     */
    private function normalizeRef(mixed $value): ?array
    {
        if (! is_array($value)) {
            return null;
        }

        $model = is_string($value['model'] ?? null) ? trim($value['model']) : '';
        $key = is_string($value['key'] ?? null) ? trim($value['key']) : '';

        if ($model === '' || $key === '') {
            return null;
        }

        return ['model' => $model, 'key' => $key];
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
     * One series when there is no split, one per distinct value when there is.
     * A missing series or bucket key becomes `(none)` rather than an empty label.
     * Per-series totals respect the measure's aggregate (`sum`, `count`, `avg`,
     * `min`, `max`) and preserve SQL NULL values rather than coercing them to 0.
     *
     * @param  list<mixed>  $rows
     * @return list<array{key: string, total: float|int|null, points: list<array{t: string|null, value: float|int|null}>}>
     */
    private function shape(array $rows, string $cast = 'float', string $aggregate = 'sum'): array
    {
        $series = [];
        $weights = [];

        foreach ($rows as $row) {
            $row = (array) $row;
            $key = array_key_exists('series', $row) ? (string) ($row['series'] ?? '') : 'total';

            if ($key === '') {
                $key = '(none)';
            }

            $rawValue = $row['value'] ?? null;
            $value = $rawValue === null ? null : $this->cast($rawValue, $cast);
            $weight = array_key_exists('weight', $row) && is_numeric($row['weight'])
                ? max(0, (int) $row['weight'])
                : ($value === null ? 0 : 1);

            $bucket = null;
            if (array_key_exists('bucket', $row)) {
                $rawBucket = $row['bucket'];
                $bucket = ($rawBucket === null || (string) $rawBucket === '') ? '(none)' : (string) $rawBucket;
            }

            $series[$key] ??= ['key' => $key, 'total' => null, 'points' => []];
            $weights[$key] ??= ['sum' => 0.0, 'weight' => 0];

            if ($value !== null) {
                if ($aggregate === 'min') {
                    $series[$key]['total'] = $series[$key]['total'] === null
                        ? $value
                        : min($series[$key]['total'], $value);
                } elseif ($aggregate === 'max') {
                    $series[$key]['total'] = $series[$key]['total'] === null
                        ? $value
                        : max($series[$key]['total'], $value);
                } elseif ($aggregate === 'avg') {
                    if ($weight > 0) {
                        $weights[$key]['sum'] += ((float) $value) * $weight;
                        $weights[$key]['weight'] += $weight;
                        $series[$key]['total'] = $weights[$key]['sum'] / $weights[$key]['weight'];
                    }
                } else {
                    $prev = $series[$key]['total'] ?? ($cast === 'int' ? 0 : 0.0);
                    $series[$key]['total'] = $prev + $value;
                }
            }

            $series[$key]['points'][] = [
                't' => $bucket,
                'value' => $value,
            ];
        }

        return array_values($series);
    }

    private function dialectForConnection(): Dialect
    {
        return Dialect::for($this->connection->getDriverName());
    }
}
