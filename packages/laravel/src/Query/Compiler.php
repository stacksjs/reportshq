<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Query;

use ReportsHQ\Laravel\Semantic\Dimension;
use ReportsHQ\Laravel\Semantic\GrainMismatch;
use ReportsHQ\Laravel\Semantic\Measure;
use ReportsHQ\Laravel\Semantic\Model;
use ReportsHQ\Laravel\Semantic\Registry;
use ReportsHQ\Laravel\Semantic\Relation;

/**
 * A block's question, as SQL.
 *
 * Pure: names in, a string and a list of bindings out, no connection and no
 * Illuminate. That is what lets the whole of it be tested with `php` and
 * nothing else, and it is where the events engine's own tests earned their
 * keep, since the expensive bugs were all arithmetic rather than plumbing.
 *
 * Three rules run through everything here.
 *
 * **Every value is a binding and every identifier came from the registry.** A
 * column that was never declared cannot reach the statement whatever a request
 * asks for, because the only names written into SQL are ones looked up by key
 * in an allowlist. There is no escaping of caller input anywhere, because no
 * caller input is ever written into the statement.
 *
 * **A measure is only evaluated at its own grain.** Every dimension, every
 * filter and the time column are resolved against the measure's model, and a
 * join path that multiplies rows is refused rather than compiled. This is the
 * rule the product's credibility rests on: `SUM(orders.total_amount)` after a
 * join to `order_items` is inflated by the basket size, silently, by a factor
 * that varies per order.
 *
 * **A join that cannot be written exactly is refused, not approximated.** A
 * relation whose columns are unknown compiles to no `ON` clause, and a missing
 * `ON` clause is a cross product rather than an error. Better to say which
 * relation is not supported yet.
 */
final class Compiler
{
    private const MAX_LIMIT = 10000;

    private const DEFAULT_DIMENSION_LIMIT = 500;

    private const MAX_FILTERS = 50;

    public function __construct(
        private readonly Registry $registry,
        private readonly Dialect $dialect,
    ) {}

    public function compile(Query $query): Compiled
    {
        $base = $this->registry->model($query->measureModel);

        if ($base === null) {
            throw new GrainMismatch("No model named '{$query->measureModel}' is registered.");
        }

        $measure = $base->measure($query->measure);

        if ($measure === null) {
            throw new GrainMismatch("'{$base->label}' has no measure called '{$query->measure}'.");
        }

        if (count($query->filters) > self::MAX_FILTERS) {
            throw new GrainMismatch('A block may have at most '.self::MAX_FILTERS.' filters.');
        }

        $joinBindings = [];
        $whereBindings = [];
        /** @var array<string, string> $joins keyed by path signature */
        $joins = [];
        /** @var array<string, string> $pathAliases maps path signature -> SQL alias/table */
        $pathAliases = ['' => $base->table];
        /** @var array<string, true> $usedAliases tracks already-bound SQL table names/aliases */
        $usedAliases = [$base->table => true];
        $selects = [];
        $groups = [];
        $wheres = [];

        // ---- The bucket ----------------------------------------------------
        $timeResolved = $query->time === null
            ? null
            : $this->dimensionFor($query->time, $measure, $joins, $joinBindings, $pathAliases, $usedAliases);
        $time = $timeResolved !== null ? $timeResolved[0] : null;
        $timeTable = $timeResolved !== null ? $timeResolved[1] : null;

        if ($time !== null && ! $time->isTemporal()) {
            $reason = $query->grain !== null
                ? "'{$time->label}' is not a date, so it cannot be bucketed by {$query->grain}."
                : "'{$time->label}' is not a date, so it cannot be used as a time range.";
            throw new GrainMismatch($reason);
        }

        $hasBucket = false;
        if ($time !== null && $timeTable !== null && $query->grain !== null) {
            $column = $this->dialect->qualify($timeTable, $time->column);
            $bucket = $this->dialect->bucket(
                $column,
                $query->grain,
                $this->offsetHours($query->timezone, $query->from ?? $query->to),
                $query->timezone,
            );

            $selects[] = "{$bucket} AS ".$this->dialect->quote('bucket');
            $groups[] = $bucket;
            $wheres[] = "{$column} IS NOT NULL";
            $hasBucket = true;
        }

        // ---- The split -----------------------------------------------------
        if ($query->dimension !== null) {
            [$dimension, $dimTable] = $this->dimensionFor($query->dimension, $measure, $joins, $joinBindings, $pathAliases, $usedAliases);
            $column = $this->dialect->qualify($dimTable, $dimension->column);

            $selects[] = "{$column} AS ".$this->dialect->quote('series');
            $groups[] = $column;
        }

        // ---- The number ----------------------------------------------------
        $selects[] = $this->aggregate($measure).' AS '.$this->dialect->quote('value');
        if ($measure->aggregate === 'avg' && $groups !== [] && $measure->column !== null) {
            $selects[] = 'COUNT('.$this->dialect->qualify($base->table, $measure->column).') AS '.$this->dialect->quote('weight');
        }

        // ---- Model-level soft-delete and where scopes ----------------------
        [$scopeClauses, $scopeBindings] = $this->modelScopeClauses($base, $base->table);
        foreach ($scopeClauses as $clause) {
            $wheres[] = $clause;
        }
        foreach ($scopeBindings as $binding) {
            $whereBindings[] = $binding;
        }

        // ---- The range -----------------------------------------------------
        if ($time !== null && $timeTable !== null) {
            $column = $this->dialect->qualify($timeTable, $time->column);
            $fromUtc = null;
            $toUtc = null;

            if ($query->from !== null) {
                $fromUtc = $this->dialect->parseUtcTimestamp($query->from, $query->timezone, false);
                $wheres[] = $this->dialect->compareTimestamp($column, '>=');
                $whereBindings[] = $this->dialect->normalizeTimestamp($query->from, $query->timezone, false);
            }

            if ($query->to !== null) {
                // Half open, so a row at exactly midnight belongs to one day
                // rather than to two. Date-only `to` values advance +1 day.
                $toUtc = $this->dialect->parseUtcTimestamp($query->to, $query->timezone, true);
                $wheres[] = $this->dialect->compareTimestamp($column, '<');
                $whereBindings[] = $this->dialect->normalizeTimestamp($query->to, $query->timezone, true);
            }

            if ($fromUtc !== null && $toUtc !== null && $fromUtc >= $toUtc) {
                throw new \InvalidArgumentException("'from' must be earlier than 'to'.");
            }
        }

        // ---- The conditions ------------------------------------------------
        foreach ($query->filters as $filter) {
            [$dimension, $filterTable] = $this->dimensionFor(
                array_filter(
                    ['model' => $filter->model, 'key' => $filter->dimension, 'relation' => $filter->relation],
                    static fn (mixed $v): bool => $v !== null,
                ),
                $measure,
                $joins,
                $joinBindings,
                $pathAliases,
                $usedAliases,
            );
            [$sql, $values] = $this->condition($filter, $this->dialect->qualify($filterTable, $dimension->column), $dimension, $query->timezone);

            $wheres[] = $sql;
            $whereBindings = [...$whereBindings, ...$values];
        }

        // ---- Assemble ------------------------------------------------------
        $sql = 'SELECT '.implode(', ', $selects)
            .' FROM '.$this->dialect->quoteTable($base->table);

        foreach ($joins as $join) {
            $sql .= ' '.$join;
        }

        if ($wheres !== []) {
            $sql .= ' WHERE '.implode(' AND ', $wheres);
        }

        if ($groups !== []) {
            $sql .= ' GROUP BY '.implode(', ', $groups);
            if ($hasBucket) {
                $sql .= ' ORDER BY '.implode(', ', $groups);
            } else {
                $sql .= ' ORDER BY '.$this->dialect->orderByDesc($this->dialect->quote('value')).', '.implode(', ', $groups);
            }
        }

        if ($query->limit > 0) {
            // Inlined rather than bound, because it is an integer this class
            // produced from an integer property and several drivers refuse a
            // bound parameter in LIMIT.
            $sql .= ' LIMIT '.min(self::MAX_LIMIT, (int) $query->limit);
        } elseif ($groups !== []) {
            // Bound unbounded high-cardinality grouped queries to protect PHP memory.
            $sql .= ' LIMIT '.($hasBucket ? self::MAX_LIMIT : self::DEFAULT_DIMENSION_LIMIT);
        }

        return new Compiled($sql, [...$joinBindings, ...$whereBindings]);
    }

    /**
     * Resolve a dimension against the measure's grain, adding any joins it needs.
     *
     * The gate. `Registry::resolve` throws when the path multiplies rows, and
     * that exception carries the message a person reads, so it is deliberately
     * not caught and reworded here.
     *
     * @param  array{model: string, key: string}  $reference
     * @param  array<string, string>  $joins
     * @param  list<string|int|float|bool>  $joinBindings
     * @param  array<string, string>  $pathAliases
     * @param  array<string, true>  $usedAliases
     * @return array{0: Dimension, 1: string}
     */
    private function dimensionFor(
        array $reference,
        Measure $measure,
        array &$joins,
        array &$joinBindings,
        array &$pathAliases,
        array &$usedAliases,
    ): array {
        $model = $this->registry->model($reference['model']);

        if ($model === null) {
            throw new GrainMismatch("No model named '{$reference['model']}' is registered.");
        }

        $dimension = $model->dimension($reference['key']);

        if ($dimension === null) {
            // Also the allowlist speaking: a column absent from the registry is
            // indistinguishable from one that never existed, which is the
            // point.
            throw new GrainMismatch("'{$model->label}' has no field called '{$reference['key']}'.");
        }

        $relationName = isset($reference['relation']) && is_string($reference['relation']) && trim($reference['relation']) !== ''
            ? trim($reference['relation'])
            : null;
        $path = $this->registry->resolve($measure, $dimension, $relationName);

        $from = $this->registry->model($measure->model);
        $pathKey = '';
        $currentAlias = $pathAliases[''];

        foreach ($path as $relation) {
            $target = $this->registry->model($relation->target);

            if ($from === null || $target === null) {
                throw new GrainMismatch("The route to '{$dimension->label}' passes through a model that is not registered.");
            }

            $nextPathKey = $pathKey === '' ? $relation->name : $pathKey.'.'.$relation->name;

            if (! isset($pathAliases[$nextPathKey])) {
                $targetAlias = $this->allocateAlias($target->table, $relation->name, $usedAliases);
                $pathAliases[$nextPathKey] = $targetAlias;

                [$clauses, $bindings] = $this->join($relation, $currentAlias, $target, $targetAlias, $usedAliases);
                foreach ($clauses as $index => $clause) {
                    $joins[$nextPathKey.':'.$index] = $clause;
                }
                foreach ($bindings as $binding) {
                    $joinBindings[] = $binding;
                }
            }

            $currentAlias = $pathAliases[$nextPathKey];
            $pathKey = $nextPathKey;
            $from = $target;
        }

        return [$dimension, $currentAlias];
    }

    /**
     * Pick the unaliased table name when free, or a collision-free alias for
     * self-joins and repeated joins to the same table.
     *
     * @param  array<string, true>  $usedAliases
     */
    private function allocateAlias(string $table, string $relationName, array &$usedAliases): string
    {
        if (! isset($usedAliases[$table])) {
            $usedAliases[$table] = true;

            return $table;
        }

        $cleanTable = preg_replace('/[^a-zA-Z0-9_]/', '_', $table) ?? $table;
        $base = $cleanTable.'__'.preg_replace('/[^a-zA-Z0-9_]/', '_', $relationName);
        if (strlen($base) > 55) {
            $base = substr($base, 0, 46).'_'.substr(md5($base), 0, 8);
        }
        $alias = $base;
        $suffix = 2;

        while (isset($usedAliases[$alias])) {
            $tag = '_'.$suffix;
            $alias = substr($base, 0, max(1, 55 - strlen($tag))).$tag;
            $suffix++;
        }

        $usedAliases[$alias] = true;

        return $alias;
    }

    /**
     * One hop as its `JOIN` clauses and bindings, or a refusal naming what is unsupported.
     *
     * `LEFT JOIN` throughout. An inner join would drop the rows a measure is
     * counting whenever the far side is missing, so an order with no member
     * would vanish from a total rather than appearing under a blank label,
     * which is a wrong number rather than an untidy chart.
     *
     * @param  array<string, true>  $usedAliases
     * @return array{0: list<string>, 1: list<string>}
     */
    private function join(Relation $relation, string $baseAlias, Model $target, string $targetAlias, array &$usedAliases): array
    {
        $targetTable = $target->table;
        $targetRef = $targetAlias === $targetTable
            ? $this->dialect->quoteTable($targetTable)
            : $this->dialect->quoteTable($targetTable).' AS '.$this->dialect->quote($targetAlias);

        [$scopeClauses, $scopeBindings] = $this->modelScopeClauses($target, $targetAlias);
        $scopeSql = $scopeClauses !== [] ? ' AND '.implode(' AND ', $scopeClauses) : '';

        if ($relation->pivot === null) {
            if ($relation->baseColumn === '' || $relation->targetColumn === '') {
                throw new GrainMismatch(
                    "The '{$relation->name}' relationship does not say which columns link the two tables, "
                    .'so it cannot be joined. Declare it in the config.'
                );
            }

            return [[
                'LEFT JOIN '.$targetRef
                    .' ON '.$this->dialect->qualify($targetAlias, $relation->targetColumn)
                    .' = '.$this->dialect->qualify($baseAlias, $relation->baseColumn)
                    .$scopeSql,
            ], $scopeBindings];
        }

        $pivot = $relation->pivot;
        if ($relation->baseColumn === '' || $relation->targetColumn === '' || $pivot->baseColumn === '' || $pivot->targetColumn === '') {
            throw new GrainMismatch(
                "The '{$relation->name}' pivot relationship does not say which columns link the tables, "
                .'so it cannot be joined. Declare it in the config.'
            );
        }

        $pivotAlias = $this->allocateAlias($pivot->table, $relation->name.'_pivot', $usedAliases);
        $pivotRef = $pivotAlias === $pivot->table
            ? $this->dialect->quoteTable($pivot->table)
            : $this->dialect->quoteTable($pivot->table).' AS '.$this->dialect->quote($pivotAlias);

        $first = 'LEFT JOIN '.$pivotRef
            .' ON '.$this->dialect->qualify($pivotAlias, $pivot->baseColumn)
            .' = '.$this->dialect->qualify($baseAlias, $relation->baseColumn);
        $bindings = [];

        if ($pivot->isMorph()) {
            // Without this the pivot hands back every owner's rows, since one
            // table holds them all. Bound as a parameter so MySQL backslashes
            // in PHP class names are never mangled or interpolated.
            $first .= ' AND '.$this->dialect->qualify($pivotAlias, (string) $pivot->typeColumn).' = ?';
            $bindings[] = (string) $pivot->typeValue;
        }

        return [[
            $first,
            'LEFT JOIN '.$targetRef
                .' ON '.$this->dialect->qualify($targetAlias, $relation->targetColumn)
                .' = '.$this->dialect->qualify($pivotAlias, $pivot->targetColumn)
                .$scopeSql,
        ], [...$bindings, ...$scopeBindings]];
    }

    /**
     * Build SQL clauses and bindings for a model's `softDeleteColumn` and `where` scopes.
     *
     * @return array{0: list<string>, 1: list<string|int|float|bool>}
     */
    private function modelScopeClauses(Model $model, string $tableAlias): array
    {
        $clauses = [];
        $bindings = [];

        if ($model->softDeleteColumn !== null && $model->softDeleteColumn !== '') {
            $clauses[] = $this->dialect->qualify($tableAlias, $model->softDeleteColumn).' IS NULL';
        }

        foreach ($model->where as $column => $value) {
            $qualified = $this->dialect->qualify($tableAlias, $column);
            if ($value === null) {
                $clauses[] = "{$qualified} IS NULL";
            } else {
                $clauses[] = "{$qualified} = ?";
                $bindings[] = $value;
            }
        }

        return [$clauses, $bindings];
    }

    private function aggregate(Measure $measure): string
    {
        $model = $this->registry->model($measure->model);
        $column = $measure->column === null || $model === null
            ? null
            : $this->dialect->qualify($model->table, $measure->column);

        return match ($measure->aggregate) {
            'count' => 'COUNT(*)',
            'count_distinct' => "COUNT(DISTINCT {$column})",
            // COALESCE, so a range with no matching rows reports zero revenue
            // rather than null, which a chart would otherwise draw as a gap and
            // a total would read as unknown.
            'sum' => "COALESCE(SUM({$column}), 0)",
            'avg' => "AVG({$column})",
            'min' => "MIN({$column})",
            'max' => "MAX({$column})",
        };
    }

    /** @return array{0: string, 1: list<string|int|float|bool>} */
    private function condition(Filter $filter, string $column, Dimension $dimension, string $timezone): array
    {
        if ($filter->operator === 'in' || $filter->operator === 'not_in') {
            /** @var array<int, string|int|float|bool> $list */
            $list = is_array($filter->value) ? array_values($filter->value) : [];
            $values = [];
            foreach ($list as $item) {
                $values[] = ($dimension->isTemporal() && is_string($item))
                    ? $this->dialect->normalizeTimestamp($item, $timezone, false)
                    : $item;
            }
            $placeholders = implode(', ', array_fill(0, count($values), '?'));
            if ($filter->operator === 'not_in') {
                return ["({$column} NOT IN ({$placeholders}) OR {$column} IS NULL)", $values];
            }

            return ["{$column} IN ({$placeholders})", $values];
        }

        $value = $filter->value;
        $isTemporalCmp = $dimension->isTemporal() && is_string($value) && in_array($filter->operator, ['is', 'is_not', 'gt', 'gte', 'lt', 'lte'], true);
        if ($isTemporalCmp) {
            $value = $this->dialect->normalizeTimestamp($value, $timezone, false);
        }

        return match ($filter->operator) {
            'is' => [$isTemporalCmp ? $this->dialect->compareTimestamp($column, '=') : "{$column} = ?", [$value]],
            // `IS DISTINCT FROM` semantics by hand: a null column is not equal
            // to anything, so a plain `<> ?` silently drops every row that has
            // no value, and "status is not cancelled" would lose the orders
            // with no status at all.
            'is_not' => [$isTemporalCmp ? '('.$this->dialect->compareTimestamp($column, '<>')." OR {$column} IS NULL)" : "({$column} <> ? OR {$column} IS NULL)", [$value]],
            'contains' => [$this->dialect->contains($column), ['%'.$this->escapeLike((string) $value).'%']],
            'starts_with' => [$this->dialect->contains($column), [$this->escapeLike((string) $value).'%']],
            'gt' => [$isTemporalCmp ? $this->dialect->compareTimestamp($column, '>') : "{$column} > ?", [$value]],
            'gte' => [$isTemporalCmp ? $this->dialect->compareTimestamp($column, '>=') : "{$column} >= ?", [$value]],
            'lt' => [$isTemporalCmp ? $this->dialect->compareTimestamp($column, '<') : "{$column} < ?", [$value]],
            'lte' => [$isTemporalCmp ? $this->dialect->compareTimestamp($column, '<=') : "{$column} <= ?", [$value]],
            'exists' => ["{$column} IS NOT NULL", []],
            'not_exists' => ["{$column} IS NULL", []],
        };
    }

    private function escapeLike(string $value): string
    {
        return str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $value);
    }

    /**
     * The zone's offset in hours at the start of the range.
     *
     * Taken once rather than per row, which is the trade the dialects document:
     * exact except across a daylight saving boundary, where one bucket is an
     * hour wide or three.
     */
    private function offsetHours(string $timezone, ?string $at): float
    {
        try {
            $zone = new \DateTimeZone($timezone);
            $moment = new \DateTimeImmutable($at ?? 'now', new \DateTimeZone('UTC'));

            return $zone->getOffset($moment) / 3600;
        } catch (\Throwable) {
            /*
             * Throwable, not Exception.
             *
             * The promise here is that a stored report carrying a zone that has
             * since been renamed still draws, in UTC, rather than failing to
             * draw — and `Exception` does not deliver that. With xdebug loaded,
             * constructing DateInvalidTimeZoneException is itself an Error,
             * because xdebug attaches $xdebug_message to it and the class takes
             * no dynamic properties. An Error is not an Exception, so the
             * fallback was skipped and the report died on the very input this
             * exists to survive. Anything thrown here means the zone or anchor
             * timestamp is unusable, and the answer is UTC.
             */
            return 0.0;
        }
    }
}
