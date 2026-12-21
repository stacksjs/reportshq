<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Reports;

/**
 * Threshold alert evaluation against rendered report blocks.
 *
 * Parity with `@reportshq/stacks` `evaluateAlerts()`.
 */
final class Alert
{
    public const OPERATORS = ['gt', 'gte', 'lt', 'lte', 'eq', 'pct_change_below', 'pct_change_above'];

    /**
     * @param  list<array<string, mixed>>  $blocks
     * @param  list<array{block_id?: int, block_title?: string, op: string, threshold: int|float, label?: string}>  $rules
     * @return list<array{rule: array<string, mixed>, triggered: bool, actual: float|null, message: string}>
     */
    public static function evaluate(array $blocks, array $rules): array
    {
        $results = [];

        foreach ($rules as $rule) {
            $op = is_string($rule['op'] ?? null) ? $rule['op'] : '';
            $threshold = isset($rule['threshold']) && is_numeric($rule['threshold']) ? (float) $rule['threshold'] : 0.0;
            $block = self::matchBlock($blocks, $rule);
            $name = is_string($rule['label'] ?? null) && trim($rule['label']) !== ''
                ? trim($rule['label'])
                : (is_string($block['title'] ?? null) && $block['title'] !== '' ? $block['title'] : 'Metric');

            if ($block === null || (($block['error'] ?? null) !== null && $block['error'] !== '')) {
                $results[] = [
                    'rule' => $rule,
                    'triggered' => false,
                    'actual' => null,
                    'message' => "{$name} could not be evaluated.",
                ];

                continue;
            }

            $isPct = $op === 'pct_change_below' || $op === 'pct_change_above';
            $rawActual = $isPct
                ? ($block['comparison']['change'] ?? null)
                : ($block['total'] ?? null);

            if (! is_numeric($rawActual)) {
                $results[] = [
                    'rule' => $rule,
                    'triggered' => false,
                    'actual' => null,
                    'message' => "{$name} has no value to compare.",
                ];

                continue;
            }

            $actual = (float) $rawActual;
            $triggered = match ($op) {
                'gt' => $actual > $threshold,
                'gte' => $actual >= $threshold,
                'lt' => $actual < $threshold,
                'lte' => $actual <= $threshold,
                'eq' => $actual === $threshold,
                'pct_change_below' => $actual < $threshold,
                'pct_change_above' => $actual > $threshold,
                default => false,
            };

            $fmtActual = $isPct ? sprintf('%.1f%%', $actual * 100) : (string) $actual;
            $fmtThreshold = $isPct ? sprintf('%.1f%%', $threshold * 100) : (string) $threshold;

            $results[] = [
                'rule' => $rule,
                'triggered' => $triggered,
                'actual' => $actual,
                'message' => $triggered
                    ? "Alert triggered: {$name} is {$fmtActual} ({$op} {$fmtThreshold})."
                    : "{$name} is {$fmtActual} (within threshold).",
            ];
        }

        return $results;
    }

    /**
     * @param  list<array<string, mixed>>  $blocks
     * @param  array<string, mixed>  $rule
     * @return array<string, mixed>|null
     */
    private static function matchBlock(array $blocks, array $rule): ?array
    {
        if (isset($rule['block_id'])) {
            foreach ($blocks as $block) {
                if (($block['id'] ?? null) == $rule['block_id']) {
                    return $block;
                }
            }

            return null;
        }

        if (isset($rule['block_title']) && is_string($rule['block_title'])) {
            foreach ($blocks as $block) {
                if (($block['title'] ?? null) === $rule['block_title']) {
                    return $block;
                }
            }

            return null;
        }

        foreach ($blocks as $block) {
            if (($block['kind'] ?? null) !== 'note') {
                return $block;
            }
        }

        return null;
    }
}
