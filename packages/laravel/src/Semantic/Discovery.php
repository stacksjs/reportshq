<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Semantic;

use Illuminate\Database\Eloquent\Model as Eloquent;
use Illuminate\Database\Eloquent\Relations\Relation as EloquentRelation;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * A first draft of the registry, read from the application's own models.
 *
 * Deliberately a draft. Discovery gets the shape right and cannot get the
 * meaning right: it can see that `orders.total_amount` is an integer, and it
 * cannot see that the integer is cents, that `member_id` is the customer while
 * `user_id` is the login, or that a subscription's value is `unit_price`
 * multiplied by `quantity` and lives in no column at all. So this writes a
 * config file for a person to correct, and the corrected file is what ships.
 *
 * The one thing discovery is trusted with completely is exclusion. Every
 * column starts hidden and has to be recognised as safe to appear, rather than
 * starting visible and having to be recognised as dangerous. A builder is a
 * `SELECT` with a drag handle on it, and the cost of the two mistakes is not
 * symmetric: a missing dimension is an afternoon, and an exposed password
 * column is a disclosure.
 */
final class Discovery
{
    /**
     * Columns that never become dimensions, whatever they are called.
     *
     * Matched as substrings on a lowercased name, so `password`,
     * `password_hash` and `encrypted_password` are all caught by one entry.
     * Erring wide is free here: anything wrongly excluded is added back by
     * hand in the config, in the file whose whole purpose is being read.
     */
    public const NEVER = [
        'password', 'token', 'secret', 'api_key', 'private_key', 'signature',
        'remember_', 'two_factor', 'otp', 'recovery_code', 'session',
        'salt', 'credential', 'bearer', 'pin',
        'ssn', 'social_security', 'tax_id', 'card_number', 'cvv', 'iban',
        'date_of_birth', 'dob', 'passport', 'licence_number', 'license_number',
    ];

    /**
     * Columns that are identifiers rather than dimensions.
     *
     * A foreign key is how a join happens, not something to group by: grouping
     * revenue by `member_id` makes one series per customer, which for this
     * application is forty thousand series and a chart that is a solid block
     * of colour. The relationship it implies is discovered separately and is
     * the useful half.
     */
    private const IDENTIFIER_SUFFIXES = ['_id', '_uuid', '_key', '_hash'];

    /**
     * @param  list<class-string<Eloquent>>  $classes
     */
    public static function draft(array $classes): Registry
    {
        $models = [];

        foreach ($classes as $class) {
            $model = self::model($class);

            if ($model !== null) {
                $models[] = $model;
            }
        }

        return new Registry($models);
    }

    /** @param class-string<Eloquent> $class */
    public static function model(string $class): ?Model
    {
        if (! is_subclass_of($class, Eloquent::class)) {
            return null;
        }

        $reflection = new \ReflectionClass($class);
        if ($reflection->isAbstract() || $reflection->isInterface() || $reflection->isTrait()) {
            return null;
        }

        $instance = new $class;
        $table = $instance->getTable();
        $schema = Schema::connection($instance->getConnectionName());

        if (! $schema->hasTable($table)) {
            return null;
        }

        $key = Str::snake(class_basename($class));
        $label = Str::headline(class_basename($class));
        $casts = $instance->getCasts();
        $hidden = array_flip(array_map(static fn (string $c): string => Str::lower($c), $instance->getHidden()));

        $columns = method_exists($schema, 'getColumns')
            ? array_map(
                static function (array $col): array {
                    $rawType = (string) ($col['type'] ?? '');
                    $typeName = (string) ($col['type_name'] ?? '');
                    $resolved = Str::lower(trim($rawType)) === 'tinyint(1)'
                        ? $rawType
                        : ($typeName !== '' ? $typeName : ($rawType !== '' ? $rawType : 'string'));

                    return ['name' => (string) $col['name'], 'type' => $resolved];
                },
                $schema->getColumns($table),
            )
            : array_map(
                static fn (string $col): array => ['name' => $col, 'type' => (string) $schema->getColumnType($table, $col)],
                $schema->getColumnListing($table),
            );

        $primaryKey = $instance->getKeyName();
        $dimensions = [];
        $measures = [];

        foreach ($columns as $info) {
            $column = $info['name'];
            $cast = $casts[$column] ?? null;
            if (self::excluded($column) || isset($hidden[Str::lower($column)]) || self::isSensitiveCast($cast)) {
                continue;
            }

            $type = self::typeOf($column, is_string($cast) ? $cast : null, $info['type']);

            if (! self::isIdentifier($column, $primaryKey)) {
                $dimensions[] = new Dimension(
                    key: $column,
                    label: Str::headline($column),
                    model: $key,
                    column: $column,
                    type: $type,
                );
            }

            // A numeric column gets a sum offered against it.
            // Most will be wrong to use and are removed in the config; the
            // point of offering them is that the person editing that file sees
            // the candidates rather than having to remember them.
            if ($type === 'number' && ! self::isIdentifier($column, $primaryKey)) {
                $measures[] = new Measure(
                    key: "{$column}_sum",
                    label: 'Total '.Str::lower(Str::headline($column)),
                    aggregate: 'sum',
                    model: $key,
                    column: $column,
                    provisional: true,
                );
            }
        }

        // Counting rows is the one measure that is right on every model
        // without anybody checking it.
        $measures[] = new Measure(
            key: 'count',
            label: Str::plural($label),
            aggregate: 'count',
            model: $key,
        );

        $softDeleteColumn = method_exists($instance, 'getDeletedAtColumn')
            ? (string) $instance->getDeletedAtColumn()
            : null;
        if ($softDeleteColumn === '') {
            $softDeleteColumn = null;
        }

        return new Model(
            key: $key,
            table: $table,
            label: $label,
            grain: 'one row per '.Str::lower(Str::singular($label)),
            dimensions: $dimensions,
            measures: $measures,
            relations: self::relations($instance, $class),
            primaryKey: $instance->getKeyName(),
            softDeleteColumn: $softDeleteColumn,
        );
    }

    /**
     * The relations a model declares, and their cardinality.
     *
     * Found by calling every public method that takes no arguments and seeing
     * what comes back, which is the only way Eloquent offers: a relationship
     * is a method returning a Relation and there is no manifest of them.
     * Anything that throws is skipped, because a method with side effects or
     * an unmet dependency is not a relationship and must not stop discovery.
     *
     * @param  class-string<Eloquent>  $class
     * @return list<Relation>
     */
    private static function relations(Eloquent $instance, string $class): array
    {
        $relations = [];

        foreach ((new \ReflectionClass($class))->getMethods(\ReflectionMethod::IS_PUBLIC) as $method) {
            if ($method->class !== $class || $method->getNumberOfRequiredParameters() > 0 || $method->isStatic()) {
                continue;
            }

            $returns = $method->getReturnType();

            if (! $returns instanceof \ReflectionNamedType || $returns->isBuiltin()) {
                continue;
            }

            if (! is_a($returns->getName(), EloquentRelation::class, true)) {
                continue;
            }

            try {
                $relation = $instance->{$method->getName()}();
            } catch (\Throwable) {
                continue;
            }

            if (! $relation instanceof EloquentRelation) {
                continue;
            }

            $related = $relation->getRelated();

            $columns = self::joinColumns($relation, $instance, $related);

            if ($columns === null) {
                // A relation whose columns cannot be read is kept, with empty
                // columns, rather than dropped. Keeping it means the grain
                // check still sees the hop and still refuses a fan-out through
                // it; the compiler then says which relation it cannot write.
                // Dropping it would make the same query look answerable.
                $columns = ['base' => '', 'target' => ''];
            }

            $relations[] = new Relation(
                name: $method->getName(),
                target: Str::snake(class_basename($related)),
                cardinality: Relation::cardinalityOf(class_basename($relation)),
                baseColumn: $columns['base'],
                targetColumn: $columns['target'],
            );
        }

        return $relations;
    }

    /**
     * The two columns a hop equates, named for the side they sit on.
     *
     * Eloquent's own vocabulary flips between relation types: `getForeignKeyName`
     * is a column on the base table for a `belongsTo` and on the related table
     * for a `hasMany`. Reading them into `base` and `target` here is what lets
     * the compiler write every join the same way.
     *
     * Returns null for the shapes not handled yet, which are the ones through a
     * pivot or a morph. They are refused loudly rather than guessed at, because
     * a join missing half its condition is a cross product rather than an error.
     *
     * @return array{base: string, target: string}|null
     */
    private static function joinColumns(EloquentRelation $relation, Eloquent $instance, Eloquent $related): ?array
    {
        $type = class_basename($relation);

        if ($type === 'BelongsTo') {
            return [
                'base' => (string) $relation->getForeignKeyName(),
                'target' => (string) $relation->getOwnerKeyName(),
            ];
        }

        if (in_array($type, ['HasOne', 'HasMany'], true)) {
            $foreign = (string) $relation->getForeignKeyName();
            $local = method_exists($relation, 'getLocalKeyName')
                ? (string) $relation->getLocalKeyName()
                : $instance->getKeyName();

            return ['base' => $local, 'target' => $foreign];
        }

        // MorphOne / MorphMany require a morph type predicate and cannot be
        // expressed as a plain two-column join; return null so the compiler refuses them.
        return null;
    }

    private static function excluded(string $column): bool
    {
        $name = Str::lower($column);

        foreach (self::NEVER as $fragment) {
            if (str_contains($name, $fragment)) {
                return true;
            }
        }

        return false;
    }

    private static function isSensitiveCast(mixed $cast): bool
    {
        if (! is_string($cast)) {
            return false;
        }

        $lower = Str::lower(Str::before($cast, ':'));

        return $lower === 'hashed' || $lower === 'encrypted' || str_starts_with($lower, 'encrypted:');
    }

    private static function isIdentifier(string $column, ?string $primaryKey = null): bool
    {
        if ($column === 'id' || ($primaryKey !== null && $primaryKey !== '' && $column === $primaryKey)) {
            return true;
        }

        foreach (self::IDENTIFIER_SUFFIXES as $suffix) {
            if (str_ends_with(Str::lower($column), $suffix)) {
                return true;
            }
        }

        return false;
    }

    /**
     * The dimension type, preferring the model's own cast.
     *
     * A cast is the application saying what it means; the column type is the
     * database saying how it is stored. They disagree often enough to matter:
     * an enum cast over a varchar, a boolean over a tinyint, a datetime over a
     * string. Where a cast exists it wins.
     */
    private static function typeOf(string $column, ?string $cast, string $databaseType): string
    {
        if ($cast !== null) {
            $rawCast = Str::before($cast, ':');
            // Check enum_exists with original casing before lowercasing so
            // case-sensitive PSR-4 autoloaders on Linux resolve backed enums.
            if (enum_exists($rawCast)) {
                return 'string';
            }

            $lowerCast = Str::lower($rawCast);

            if (in_array($lowerCast, ['date', 'datetime', 'immutable_date', 'immutable_datetime', 'timestamp'], true)) {
                return 'date';
            }

            if (in_array($lowerCast, ['bool', 'boolean'], true)) {
                return 'boolean';
            }

            if (in_array($lowerCast, ['int', 'integer', 'float', 'double', 'real', 'decimal'], true)) {
                return 'number';
            }
        }

        $databaseType = Str::lower(trim($databaseType));

        if (str_contains($databaseType, 'date') || str_contains($databaseType, 'time')) {
            return 'date';
        }

        if ($databaseType === 'tinyint(1)' || in_array($databaseType, ['boolean', 'bool', 'bit'], true)) {
            return 'boolean';
        }

        // Normalize native driver type names (e.g. `int(11) unsigned`, `decimal(10,2)`, `int4`, `float8`).
        $baseType = trim((string) preg_replace('/\s*\([^)]*\).*$/', '', $databaseType));
        $baseType = trim((string) preg_replace('/\s+(unsigned|signed|zerofill)\b.*$/', '', $baseType));

        if (in_array($baseType, [
            'int', 'integer', 'tinyint', 'smallint', 'mediumint', 'bigint',
            'int2', 'int4', 'int8',
            'float', 'float4', 'float8', 'double', 'double precision', 'real',
            'decimal', 'numeric', 'money',
            'serial', 'smallserial', 'bigserial',
        ], true)) {
            return 'number';
        }

        return 'string';
    }
}
