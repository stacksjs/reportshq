<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Console;

use Illuminate\Console\Command;
use Illuminate\Database\ConnectionInterface;
use ReportsHQ\Laravel\Query\Compiler;
use ReportsHQ\Laravel\Query\Dialect;
use ReportsHQ\Laravel\Query\Query;
use ReportsHQ\Laravel\Reports\Report;
use ReportsHQ\Laravel\Semantic\Registry;

/**
 * CI schema-drift and report-query validator (`php artisan reportshq:check`).
 *
 * Dry-compiles every block of every stored report against the current semantic
 * registry so renamed columns or invalid grains fail CI before deploy.
 */
class CheckReports extends Command
{
    protected $signature = 'reportshq:check';

    protected $description = 'Validate all ReportsHQ semantic models and stored reports against the compiler';

    public function handle(Registry $registry, ConnectionInterface $connection): int
    {
        $dialect = Dialect::for($connection->getDriverName());
        $compiler = new Compiler($registry, $dialect);
        $issues = [];
        $checkedReports = 0;
        $checkedBlocks = 0;

        foreach (Report::query()->with('blocks')->get() as $report) {
            $checkedReports++;
            foreach ($report->blocks as $block) {
                $checkedBlocks++;
                if ($block->isNote()) {
                    continue;
                }

                $q = is_array($block->query) ? $block->query : [];
                $model = is_string($q['model'] ?? null) ? trim($q['model']) : '';
                $measure = is_string($q['measure'] ?? null) ? trim($q['measure']) : '';
                $label = $block->title ?: "block#{$block->id}";

                if ($model === '' || $measure === '') {
                    $issues[] = "[{$report->slug}] {$label}: missing model or measure.";

                    continue;
                }

                try {
                    $dimension = is_array($q['dimension'] ?? null) && is_string($q['dimension']['key'] ?? null)
                        ? [
                            'model' => is_string($q['dimension']['model'] ?? null) ? $q['dimension']['model'] : $model,
                            'key' => $q['dimension']['key'],
                            ...(is_string($q['dimension']['relation'] ?? null) ? ['relation' => $q['dimension']['relation']] : []),
                        ]
                        : null;
                    $time = is_array($q['time'] ?? null) && is_string($q['time']['key'] ?? null)
                        ? [
                            'model' => is_string($q['time']['model'] ?? null) ? $q['time']['model'] : $model,
                            'key' => $q['time']['key'],
                        ]
                        : null;
                    $grain = $time !== null && is_string($q['grain'] ?? null) ? $q['grain'] : null;

                    $compiler->compile(new Query(
                        measureModel: $model,
                        measure: $measure,
                        dimension: $dimension,
                        time: $time,
                        grain: $grain,
                        timezone: $report->timezone ?: 'UTC',
                    ));
                } catch (\Throwable $error) {
                    $issues[] = "[{$report->slug}] {$label}: {$error->getMessage()}";
                }
            }
        }

        if ($issues !== []) {
            foreach ($issues as $issue) {
                $this->error($issue);
            }
            $this->error(sprintf('ReportsHQ check failed with %d issue(s).', count($issues)));

            return self::FAILURE;
        }

        $this->info(sprintf(
            'ReportsHQ check passed: %d model(s), %d report(s), %d block(s).',
            count($registry->models),
            $checkedReports,
            $checkedBlocks,
        ));

        return self::SUCCESS;
    }
}
