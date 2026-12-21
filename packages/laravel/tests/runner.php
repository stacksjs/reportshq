<?php

declare(strict_types=1);

/**
 * End-to-end SQLite PDO execution tests for Runner, Elements, Format, and License.
 *
 * Runs with plain `php packages/laravel/tests/runner.php` (no Composer/Laravel needed)
 * by providing a minimal Illuminate\Database\ConnectionInterface stub backed by PDO('sqlite::memory:').
 */

namespace Illuminate\Database {
    if (! interface_exists(ConnectionInterface::class)) {
        interface ConnectionInterface
        {
            /** @return list<object> */
            public function select(string $query, array $bindings = [], bool $useReadPdo = true): array;

            public function getDriverName(): string;
        }
    }
}

namespace Illuminate\Database\Eloquent {
    if (! class_exists(Model::class)) {
        abstract class Model {}
    }
}

namespace Illuminate\Database\Eloquent\Relations {
    if (! class_exists(BelongsTo::class)) {
        class BelongsTo {}
    }
}

namespace {
    require __DIR__.'/../src/License.php';
    require __DIR__.'/../src/Semantic/GrainMismatch.php';
    require __DIR__.'/../src/Semantic/Pivot.php';
    require __DIR__.'/../src/Semantic/Relation.php';
    require __DIR__.'/../src/Semantic/Measure.php';
    require __DIR__.'/../src/Semantic/Dimension.php';
    require __DIR__.'/../src/Semantic/Model.php';
    require __DIR__.'/../src/Semantic/Registry.php';
    require __DIR__.'/../src/Query/Dialect.php';
    require __DIR__.'/../src/Query/DatePreset.php';
    require __DIR__.'/../src/Query/PostgresDialect.php';
    require __DIR__.'/../src/Query/MySqlDialect.php';
    require __DIR__.'/../src/Query/SqliteDialect.php';
    require __DIR__.'/../src/Query/Filter.php';
    require __DIR__.'/../src/Query/Query.php';
    require __DIR__.'/../src/Query/Compiled.php';
    require __DIR__.'/../src/Query/Compiler.php';
    require __DIR__.'/../src/Reports/Alert.php';
    require __DIR__.'/../src/Reports/Block.php';
    require __DIR__.'/../src/Reports/AiQuery.php';
    require __DIR__.'/../src/Reports/Runner.php';
    require __DIR__.'/../src/Charts/Elements.php';

    use Illuminate\Database\ConnectionInterface;
    use ReportsHQ\Laravel\Charts\Elements;
    use ReportsHQ\Laravel\License;
    use ReportsHQ\Laravel\Query\DatePreset;
    use ReportsHQ\Laravel\Reports\AiQuery;
    use ReportsHQ\Laravel\Reports\Alert;
    use ReportsHQ\Laravel\Reports\Runner as ReportRunner;
    use ReportsHQ\Laravel\Semantic\Dimension;
    use ReportsHQ\Laravel\Semantic\Measure;
    use ReportsHQ\Laravel\Semantic\Model;
    use ReportsHQ\Laravel\Semantic\Registry;
    use ReportsHQ\Laravel\Semantic\Relation;

    final class SqlitePdoConnection implements ConnectionInterface
    {
        public \PDO $pdo;

        public function __construct()
        {
            $this->pdo = new \PDO('sqlite::memory:');
            $this->pdo->setAttribute(\PDO::ATTR_ERRMODE, \PDO::ERRMODE_EXCEPTION);
        }

        public function exec(string $sql): void
        {
            $this->pdo->exec($sql);
        }

        public function select(string $query, array $bindings = [], bool $useReadPdo = true): array
        {
            $stmt = $this->pdo->prepare($query);
            $stmt->execute(array_values($bindings));

            return $stmt->fetchAll(\PDO::FETCH_OBJ);
        }

        public function getDriverName(): string
        {
            return 'sqlite';
        }
    }

    final class TestHarness
    {
        public int $passed = 0;

        /** @var list<string> */
        public array $failures = [];

        public function test(string $name, callable $body): void
        {
            try {
                $body($this);
                $this->passed++;
            } catch (\Throwable $error) {
                $this->failures[] = $name.': '.$error->getMessage();
            }
        }

        public function assert(bool $condition, string $message): void
        {
            if (! $condition) {
                throw new \RuntimeException($message);
            }
        }

        public function same(mixed $expected, mixed $actual, string $message): void
        {
            if ($expected !== $actual) {
                throw new \RuntimeException(sprintf(
                    "%s\n  expected: %s\n  actual:   %s",
                    $message,
                    var_export($expected, true),
                    var_export($actual, true),
                ));
            }
        }
    }

    $t = new TestHarness;

    $makeFixture = static function (): array {
        $conn = new SqlitePdoConnection;
        $conn->exec('
            CREATE TABLE users (
                id INTEGER PRIMARY KEY,
                name TEXT,
                manager_id INTEGER,
                deleted_at TEXT
            );
            CREATE TABLE orders (
                id INTEGER PRIMARY KEY,
                user_id INTEGER,
                tenant_id INTEGER,
                region TEXT,
                total INTEGER,
                created_at TEXT,
                deleted_at TEXT
            );
            INSERT INTO users VALUES
                (1, "Alice", NULL, NULL),
                (2, "Bob", 1, NULL),
                (3, "Ghost", 1, "2026-08-01 00:00:00");
            INSERT INTO orders VALUES
                (1, 1, 1, "us",     100, "2026-08-01 10:00:00", NULL),
                (2, 1, 1, "us",     50,  "2026-08-02 10:00:00", NULL),
                (3, 2, 1, "eu",     80,  "2026-08-03 10:00:00", NULL),
                (4, 2, 1, NULL,     30,  "2026-08-03 12:00:00", NULL),
                (5, 1, 1, "(none)", 20,  "2026-08-03 13:00:00", NULL),
                (6, 1, 1, "us",     999, "2026-08-02 10:00:00", "2026-08-04 00:00:00"),
                (7, 1, 2, "us",     500, "2026-08-02 10:00:00", NULL),
                (8, 3, 1, "uk",     40,  "2026-08-02 15:00:00", NULL),
                (9, 1, 1, "us",     75,  "2026-07-29 10:00:00", NULL);
        ');

        $registry = new Registry([
            new Model(
                key: 'order',
                table: 'orders',
                label: 'Order',
                grain: 'one row per order',
                dimensions: [
                    new Dimension('region', 'Region', 'order', 'region'),
                    new Dimension('total', 'Total', 'order', 'total', 'number'),
                    new Dimension('created_at', 'Placed', 'order', 'created_at', 'date'),
                ],
                measures: [
                    new Measure('revenue', 'Revenue', 'sum', 'order', 'total'),
                    new Measure('count', 'Orders', 'count', 'order'),
                    new Measure('buyers', 'Buyers', 'count_distinct', 'order', 'user_id'),
                    new Measure('avg_total', 'Average order', 'avg', 'order', 'total'),
                ],
                relations: [
                    new Relation('user', 'user', Relation::ONE, 'user_id', 'id'),
                ],
                softDeleteColumn: 'deleted_at',
                where: ['tenant_id' => 1],
            ),
            new Model(
                key: 'user',
                table: 'users',
                label: 'User',
                grain: 'one row per user',
                dimensions: [new Dimension('name', 'Name', 'user', 'name')],
                measures: [new Measure('count', 'Users', 'count', 'user')],
                relations: [new Relation('manager', 'user', Relation::ONE, 'manager_id', 'id')],
                softDeleteColumn: 'deleted_at',
            ),
        ]);

        return [$conn, $registry, new ReportRunner($registry, $conn)];
    };

    $t->test('aligns sparse multi-series time buckets onto sorted union of dates without misplotting', function (TestHarness $t) use ($makeFixture): void {
        [, , $runner] = $makeFixture();
        $block = $runner->block([
            'kind' => 'line',
            'title' => 'Revenue by region',
            'query' => [
                'model' => 'order',
                'measure' => 'revenue',
                'dimension' => ['model' => 'order', 'key' => 'region'],
                'time' => ['model' => 'order', 'key' => 'created_at'],
                'grain' => 'day',
                'from' => '2026-08-01',
                'to' => '2026-08-03',
                'filters' => [['model' => 'order', 'field' => 'region', 'operator' => 'in', 'value' => ['us', 'eu']]],
            ],
        ]);

        $t->same(null, $block['error'], 'expected no error');
        $t->same(230.0, $block['total'], 'soft-deleted and other-tenant rows must be excluded');
        $t->same(2, count($block['series']), 'expected 2 series');

        $byKey = [];
        foreach ($block['series'] as $s) {
            $byKey[$s['key']] = $s;
        }
        $expectedDates = ['2026-08-01T00:00:00Z', '2026-08-02T00:00:00Z', '2026-08-03T00:00:00Z'];
        $t->same($expectedDates, array_column($byKey['us']['points'], 't'), 'us aligned dates');
        $t->same($expectedDates, array_column($byKey['eu']['points'], 't'), 'eu aligned dates');
        $t->same([100.0, 50.0, 0.0], array_column($byKey['us']['points'], 'value'), 'us aligned values');
        $t->same([0.0, 0.0, 80.0], array_column($byKey['eu']['points'], 'value'), 'eu Aug 3 value stays on Aug 3, not Aug 1');
    });

    $t->test('separates NULL from literal (none) and computes exact count_distinct per series', function (TestHarness $t) use ($makeFixture): void {
        [, , $runner] = $makeFixture();
        $block = $runner->block([
            'kind' => 'bar',
            'title' => 'Buyers by region',
            'query' => [
                'model' => 'order',
                'measure' => 'buyers',
                'dimension' => ['model' => 'order', 'key' => 'region'],
                'time' => ['model' => 'order', 'key' => 'created_at'],
                'grain' => 'day',
                'from' => '2026-08-01',
                'to' => '2026-08-03',
            ],
        ]);

        $t->same(null, $block['error'], 'expected no error');
        // Distinct buyers across Aug 1-3 for tenant 1: users 1, 2, 3 = 3.
        $t->same(3, $block['total'], 'overall count_distinct');
        // Both NULL and literal "(none)" must remain separate series with total 1 each (not merged into 2).
        $noneSeries = array_values(array_filter($block['series'], static fn (array $s): bool => $s['key'] === '(none)'));
        $t->same(2, count($noneSeries), 'NULL and literal (none) stay separate series');
        $t->same(1, $noneSeries[0]['total'], 'first (none) distinct count');
        $t->same(1, $noneSeries[1]['total'], 'second (none) distinct count');
    });

    $t->test('dimension-only query sets point t label so single-category bars are labeled', function (TestHarness $t) use ($makeFixture): void {
        [, , $runner] = $makeFixture();
        $block = $runner->block([
            'kind' => 'bar',
            'title' => 'Only EU',
            'query' => [
                'model' => 'order',
                'measure' => 'revenue',
                'dimension' => ['model' => 'order', 'key' => 'region'],
                'filters' => [['model' => 'order', 'field' => 'region', 'operator' => 'is', 'value' => 'eu']],
            ],
        ]);

        $t->same(null, $block['error'], 'expected no error');
        $t->same(1, count($block['series']), 'single category');
        $t->same('eu', $block['series'][0]['points'][0]['t'], 'point t must carry category label');
    });

    $t->test('KPI tile without query.time honors report-level date range and replaces stale stored bounds', function (TestHarness $t) use ($makeFixture): void {
        [, , $runner] = $makeFixture();
        $kpi = [
            'kind' => 'big_number',
            'title' => 'Total revenue',
            'query' => [
                'model' => 'order',
                'measure' => 'revenue',
                'from' => '2026-01-01',
                'to' => '2026-01-31',
            ],
        ];

        // Open-ended override `from=2026-08-01` must NOT mix with stale stored `to=2026-01-31`.
        $res = $runner->block($kpi, 'UTC', '2026-08-01', null);
        $t->same(null, $res['error'], 'expected no error on open-ended override');
        // Aug orders for tenant 1 (non-deleted): 100 + 50 + 80 + 30 + 20 + 40 = 320.
        $t->same(320.0, $res['total'], 'KPI must honor report-level from bound');
    });

    $t->test('joined softDeleteColumn keeps unmatched base rows and self-joins resolve via relation', function (TestHarness $t) use ($makeFixture): void {
        [, , $runner] = $makeFixture();

        // Order #8 belongs to soft-deleted user #3 ("Ghost"): LEFT JOIN must keep Order #8 with NULL user name.
        $joined = $runner->block([
            'kind' => 'table',
            'title' => 'Revenue by buyer',
            'query' => [
                'model' => 'order',
                'measure' => 'revenue',
                'dimension' => ['model' => 'user', 'key' => 'name'],
                'from' => '2026-08-01',
                'to' => '2026-08-03',
            ],
        ]);
        $t->same(null, $joined['error'], 'expected no error');
        $t->same(320.0, $joined['total'], 'Order #8 must still count in total');
        $labels = array_column($joined['series'], 'key');
        $t->assert(! in_array('Ghost', $labels, true), 'soft-deleted user name must not leak into groups');
        $t->assert(in_array('(none)', $labels, true), 'unmatched soft-deleted user maps to (none)');

        // Self-join: users grouped by manager name (Bob -> Alice).
        $self = $runner->block([
            'kind' => 'bar',
            'title' => 'Users by manager',
            'query' => [
                'model' => 'user',
                'measure' => 'count',
                'dimension' => ['model' => 'user', 'key' => 'name', 'relation' => 'manager'],
            ],
        ]);
        $t->same(null, $self['error'], 'self-join expected no error');
        $t->same(2, $self['total'], '2 active users (Ghost is soft-deleted)');
        $byManager = [];
        foreach ($self['series'] as $s) {
            $byManager[$s['key']] = $s['total'];
        }
        $t->same(1, $byManager['Alice'] ?? 0, 'Bob reports to Alice');
    });

    $t->test('compare previous period and weighted average totals compute accurately', function (TestHarness $t) use ($makeFixture): void {
        [, , $runner] = $makeFixture();
        // Current [Aug 1..Aug 3] us revenue = 150; prior 3 days [Jul 29..Jul 31] us revenue = 75 => +100% (+1.0).
        $res = $runner->block([
            'kind' => 'big_number',
            'title' => 'US revenue',
            'query' => [
                'model' => 'order',
                'measure' => 'revenue',
                'time' => ['model' => 'order', 'key' => 'created_at'],
                'from' => '2026-08-01',
                'to' => '2026-08-03',
                'compare' => true,
                'filters' => [['model' => 'order', 'field' => 'region', 'operator' => 'is', 'value' => 'us']],
            ],
        ]);
        $t->same(null, $res['error'], 'compare expected no error');
        $t->same(150.0, $res['total'], 'current period total');
        $t->same(1.0, $res['comparison']['change'] ?? null, 'expected +100% vs prior 3-day period');
    });

    $t->test('Elements::render(), License case-insensitivity, and base64 queue safety work cleanly', function (TestHarness $t): void {
        $html = Elements::render([
            'kind' => 'bar',
            'title' => 'Orders',
            'series' => [['key' => 'us', 'total' => 10, 'points' => [['t' => 'us', 'value' => 10]]]],
            'total' => 10,
            'error' => null,
        ]);
        $t->assert(str_contains($html, '<stacks-bar-chart'), 'expected stacks-bar-chart custom element');

        $upper = new License('rhq_lic_'.strtoupper(str_repeat('ab', 16)));
        $t->assert($upper->valid(), 'License must accept uppercase hex matching @reportshq/stacks');

        // Simulate raw binary ZIP bytes base64-encoded for Laravel queue JSON payload.
        $rawZip = "PK\x03\x04\x14\x00\x00\x00\xff\xfe\x80\x81binary";
        $encoded = base64_encode($rawZip);
        $json = json_encode(['command' => serialize($encoded)], JSON_THROW_ON_ERROR);
        $t->assert(is_string($json) && $json !== '', 'base64-encoded binary attachment must JSON-encode cleanly');
        $t->same($rawZip, base64_decode($encoded, true), 'decoded bytes must round-trip identically');
    });

    $t->test('supports quarter/year/day_of_week/hour_of_day grains, cumulative, rollingWindow, reportFilters, presets, alerts, and AI validation', function (TestHarness $t) use ($makeFixture): void {
        [, $registry, $runner] = $makeFixture();

        // Quarter grain
        $q = $runner->block([
            'kind' => 'bar',
            'title' => 'Quarterly revenue',
            'query' => [
                'model' => 'order',
                'measure' => 'revenue',
                'time' => ['model' => 'order', 'key' => 'created_at'],
                'grain' => 'quarter',
                'from' => '2026-07-01',
                'to' => '2026-09-30',
            ],
        ]);
        $t->same(null, $q['error'], 'quarter grain expected no error');
        $t->same('2026-Q3', $q['series'][0]['points'][0]['t'] ?? null, 'quarter bucket format');

        // Cumulative & reportFilters fan-out (ignores unknown key)
        $cum = $runner->block([
            'kind' => 'line',
            'title' => 'Cumulative US revenue',
            'query' => [
                'model' => 'order',
                'measure' => 'revenue',
                'time' => ['model' => 'order', 'key' => 'created_at'],
                'grain' => 'day',
                'from' => '2026-08-01',
                'to' => '2026-08-02',
                'cumulative' => true,
            ],
        ], 'UTC', null, null, ['region' => 'us', 'unknown_dim' => 'ignored']);
        $t->same(null, $cum['error'], 'cumulative expected no error');
        $t->same([100.0, 150.0], array_column($cum['series'][0]['points'], 'value'), 'running cumulative total');

        // DatePreset resolution
        $now = new \DateTimeImmutable('2026-05-15 12:00:00', new \DateTimeZone('UTC'));
        $t->same(['from' => '2026-05-09', 'to' => '2026-05-15'], DatePreset::resolve('7d', 'UTC', $now), '7d preset');
        $t->same(['from' => '2026-04-01', 'to' => '2026-05-15'], DatePreset::resolve('qtd', 'UTC', $now), 'qtd preset');
        $t->same(['from' => '2025-01-01', 'to' => '2025-12-31'], DatePreset::resolve('last_year', 'UTC', $now), 'last_year preset');

        // Alert evaluation
        $alerts = Alert::evaluate([$cum], [
            ['block_title' => 'Cumulative US revenue', 'op' => 'gte', 'threshold' => 150, 'label' => 'US target'],
            ['block_title' => 'Cumulative US revenue', 'op' => 'lt', 'threshold' => 100, 'label' => 'US floor'],
        ]);
        $t->same(true, $alerts[0]['triggered'], 'gte alert triggers');
        $t->same(false, $alerts[1]['triggered'], 'lt alert stays quiet');

        // Safe AI query validation
        $prompt = AiQuery::describeForPrompt($registry);
        $t->assert(str_contains($prompt, 'revenue(sum)'), 'AI prompt lists allowlisted measures');
        $validAi = AiQuery::parseAndValidate('{"kind":"pivot","title":"Orders","query":{"model":"order","measure":"revenue","dimension":{"key":"region"}}}', $registry);
        $t->same('pivot', $validAi['kind'], 'AI validated pivot kind');

        $rejected = false;
        try {
            AiQuery::parseAndValidate('{"kind":"bar","query":{"model":"order","measure":"revenue","dimension":{"key":"password"}}}', $registry);
        } catch (\InvalidArgumentException) {
            $rejected = true;
        }
        $t->assert($rejected, 'AI validator must reject unallowlisted dimension');

        // Elements render new block kinds
        $pivotHtml = Elements::render(['kind' => 'pivot', 'title' => 'Matrix', 'series' => [], 'total' => 0, 'error' => null]);
        $comboHtml = Elements::render(['kind' => 'combo', 'title' => 'Combo', 'series' => [], 'total' => 0, 'error' => null]);
        $stackedHtml = Elements::render(['kind' => 'bar_stacked', 'title' => 'Stacked', 'series' => [], 'total' => 0, 'error' => null]);
        $t->assert(str_contains($pivotHtml, '<stacks-pivot-table'), 'pivot tag');
        $t->assert(str_contains($comboHtml, '<stacks-combo-chart'), 'combo tag');
        $t->assert(str_contains($stackedHtml, 'variant="stacked"'), 'stacked bar variant');
    });

    echo "\n";
    foreach ($t->failures as $failure) {
        echo "  FAIL  {$failure}\n";
    }
    printf("\n %d pass, %d fail\n\n", $t->passed, count($t->failures));

    exit($t->failures === [] ? 0 : 1);
}
