<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Query;

/**
 * One condition on a dimension.
 *
 * The same eight operators the events engine shipped, deliberately: reports
 * written against one have to keep meaning the same thing against the other,
 * and an operator that exists in only one of them is a report that cannot move.
 */
final class Filter
{
    public const OPERATORS = ['is', 'is_not', 'contains', 'starts_with', 'gt', 'gte', 'lt', 'lte', 'in', 'not_in', 'exists', 'not_exists'];

    /** Operators that carry no value, because the test is presence. */
    public const VALUELESS = ['exists', 'not_exists'];

    /** Operators that require a non-empty list of scalar values. */
    public const LIST_OPERATORS = ['in', 'not_in'];

    /** Alias map so Stacks-style symbolic operators work seamlessly too. */
    private const ALIASES = [
        '=' => 'is',
        '!=' => 'is_not',
        '>' => 'gt',
        '>=' => 'gte',
        '<' => 'lt',
        '<=' => 'lte',
    ];

    public readonly string $operator;

    /**
     * @param  string|int|float|bool|array<int, string|int|float|bool>|null  $value
     */
    public function __construct(
        public readonly string $model,
        public readonly string $dimension,
        string $operator,
        public readonly string|int|float|bool|array|null $value = null,
        public readonly ?string $relation = null,
    ) {
        $normalized = self::ALIASES[$operator] ?? $operator;
        if (! in_array($normalized, self::OPERATORS, true)) {
            throw new \InvalidArgumentException(
                "Unknown operator '{$operator}'. Known: ".implode(', ', self::OPERATORS).'.'
            );
        }
        $this->operator = $normalized;

        if (in_array($this->operator, self::LIST_OPERATORS, true)) {
            if (! is_array($value) || $value === []) {
                throw new \InvalidArgumentException("Operator '{$this->operator}' needs a non-empty list of values.");
            }
            if (count($value) > 500) {
                throw new \InvalidArgumentException("Operator '{$this->operator}' accepts at most 500 values.");
            }
            foreach ($value as $item) {
                if (! is_scalar($item)) {
                    throw new \InvalidArgumentException("Operator '{$this->operator}' values must be strings, numbers, or booleans.");
                }
            }

            return;
        }

        // A `is` with no value is not "match anything", it is a filter somebody
        // half filled in, and answering it would quietly widen their report.
        if (! in_array($this->operator, self::VALUELESS, true)) {
            if ($value === null || is_array($value)) {
                throw new \InvalidArgumentException("Operator '{$this->operator}' needs a scalar value.");
            }
        }
    }

    public function isValueless(): bool
    {
        return in_array($this->operator, self::VALUELESS, true);
    }
}
