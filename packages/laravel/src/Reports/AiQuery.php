<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Reports;

use ReportsHQ\Laravel\Query\DatePreset;
use ReportsHQ\Laravel\Query\Dialect;
use ReportsHQ\Laravel\Query\Filter;
use ReportsHQ\Laravel\Semantic\Registry;

/**
 * Safe AI semantic query prompt generator and strict JSON validator.
 *
 * Emits ONLY allowlisted model/measure/dimension metadata (never SQL or PII)
 * and rejects any LLM proposal referencing unknown models, columns, grains, or
 * operators.
 */
final class AiQuery
{
    public static function describeForPrompt(Registry $registry): string
    {
        $lines = [
            'You generate ReportsHQ semantic query JSON objects (NEVER SQL).',
            'Return ONLY a JSON object: {"kind": "...", "title": "...", "query": { ... }}.',
            'Allowed kinds: '.implode(', ', array_filter(Block::KINDS, static fn (string $k): bool => $k !== 'note')),
            'Allowed grains: '.implode(', ', Dialect::GRAINS),
            'Allowed date presets: '.implode(', ', DatePreset::PRESETS),
            'Allowed filter operators: '.implode(', ', Filter::OPERATORS),
            'Available models (strict allowlist):',
        ];

        foreach ($registry->models as $model) {
            $measures = array_map(static fn ($m): string => "{$m->key}({$m->aggregate})", $model->measures);
            $dims = array_map(static fn ($d): string => $d->key, $model->dimensions);
            $lines[] = sprintf(
                '- model "%s": measures=[%s] dimensions=[%s]',
                $model->key,
                implode(', ', $measures),
                implode(', ', $dims),
            );
        }

        return implode("\n", $lines);
    }

    /**
     * @return array{kind: string, title?: string, query: array<string, mixed>}
     */
    public static function parseAndValidate(string $raw, Registry $registry): array
    {
        $trimmed = trim($raw);
        if (preg_match('/```(?:json)?\s*([\s\S]*?)```/i', $trimmed, $m) === 1) {
            $trimmed = trim($m[1]);
        }

        $decoded = json_decode($trimmed, true);
        if (! is_array($decoded)) {
            throw new \InvalidArgumentException('AI response did not contain a valid JSON query object.');
        }

        $kind = is_string($decoded['kind'] ?? null) ? trim($decoded['kind']) : 'bar';
        if (! in_array($kind, Block::KINDS, true) || $kind === 'note') {
            throw new \InvalidArgumentException("AI proposed unsupported block kind '{$kind}'.");
        }

        $q = is_array($decoded['query'] ?? null) ? $decoded['query'] : $decoded;
        $modelKey = is_string($q['model'] ?? null) ? trim($q['model']) : '';
        $measureKey = is_string($q['measure'] ?? null) ? trim($q['measure']) : '';
        if ($modelKey === '' || $measureKey === '') {
            throw new \InvalidArgumentException('AI query must include non-empty model and measure keys.');
        }

        $model = $registry->model($modelKey);
        if ($model === null) {
            throw new \InvalidArgumentException("AI proposed unknown model '{$modelKey}'.");
        }
        if ($model->measure($measureKey) === null) {
            throw new \InvalidArgumentException("AI proposed unknown measure '{$measureKey}' on '{$modelKey}'.");
        }

        $clean = [
            'model' => $modelKey,
            'measure' => $measureKey,
        ];

        if (is_array($q['dimension'] ?? null) && is_string($q['dimension']['key'] ?? null)) {
            $dimModelKey = is_string($q['dimension']['model'] ?? null) ? trim($q['dimension']['model']) : $modelKey;
            $dimKey = trim($q['dimension']['key']);
            $dimModel = $registry->model($dimModelKey);
            if ($dimModel === null || $dimModel->dimension($dimKey) === null) {
                throw new \InvalidArgumentException("AI proposed unknown dimension '{$dimKey}' on '{$dimModelKey}'.");
            }
            $clean['dimension'] = [
                'model' => $dimModelKey,
                'key' => $dimKey,
            ];
            if (is_string($q['dimension']['relation'] ?? null) && trim($q['dimension']['relation']) !== '') {
                $clean['dimension']['relation'] = trim($q['dimension']['relation']);
            }
        }

        if (is_array($q['time'] ?? null) && is_string($q['time']['key'] ?? null)) {
            $timeKey = trim($q['time']['key']);
            if ($model->dimension($timeKey) === null) {
                throw new \InvalidArgumentException("AI proposed unknown time dimension '{$timeKey}' on '{$modelKey}'.");
            }
            $clean['time'] = ['model' => $modelKey, 'key' => $timeKey];
        }

        if (is_string($q['grain'] ?? null) && trim($q['grain']) !== '') {
            $grain = trim($q['grain']);
            if (! in_array($grain, Dialect::GRAINS, true)) {
                throw new \InvalidArgumentException("AI proposed unknown grain '{$grain}'.");
            }
            $clean['grain'] = $grain;
        }

        if (is_string($q['preset'] ?? null) && DatePreset::isValid($q['preset'])) {
            $clean['preset'] = $q['preset'];
        }

        if (isset($q['cumulative']) && is_bool($q['cumulative'])) {
            $clean['cumulative'] = $q['cumulative'];
        }

        if (isset($q['rollingWindow']) && is_numeric($q['rollingWindow'])) {
            $clean['rollingWindow'] = max(2, min(90, (int) $q['rollingWindow']));
        }

        $out = ['kind' => $kind, 'query' => $clean];
        if (is_string($decoded['title'] ?? null) && trim($decoded['title']) !== '') {
            $out['title'] = mb_substr(trim($decoded['title']), 0, 120);
        }

        return $out;
    }
}
