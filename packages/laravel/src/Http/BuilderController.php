<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Http;

use Illuminate\Contracts\View\View;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use ReportsHQ\Laravel\Reports\Block;
use ReportsHQ\Laravel\Reports\Builder;
use ReportsHQ\Laravel\Reports\Report;
use ReportsHQ\Laravel\Reports\Runner;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Arranging a report.
 *
 * Every write goes through Builder, which packs the grid and decides what a
 * drag meant, and every response carries the canonical layout back. That is
 * what stops the browser and the database disagreeing: the client packs
 * optimistically so a drag feels immediate, and the server's answer is the one
 * that is true.
 *
 * Authorisation is the application's, through the middleware in front of these
 * routes. This package cannot know who may build a report totalling everybody's
 * orders, and a default that guessed would be worse than one that says so.
 */
final class BuilderController
{
    public function edit(Request $request, Builder $builder, Runner $runner, string $slug): View
    {
        $report = $this->find($slug);

        // The live blocks, not the published snapshot: this is the draft, and
        // seeing what a reader sees while arranging would make every change
        // invisible until publish.
        $blocks = $runner->report(
            $report->blocks()->get()->map(static fn (Block $block): array => $block->toSnapshot())->all(),
            $report->timezone,
        );

        return view('reportshq::builder', [
            'report' => $report,
            'blocks' => $blocks,
            'choices' => $builder->choices(),
        ]);
    }

    public function store(Request $request, Builder $builder): JsonResponse|RedirectResponse
    {
        $rawName = $request->input('name', 'Untitled report');
        if (! is_string($rawName)) {
            return response()->json(['message' => 'Report name must be a string.'], 422);
        }

        $name = mb_substr(trim($rawName), 0, 255);

        $report = $builder->create(
            $name === '' ? 'Untitled report' : $name,
            $request->user()?->getAuthIdentifier() === null ? null : (string) $request->user()->getAuthIdentifier(),
        );

        if ($request->expectsJson() || ! Route::has('reportshq.edit')) {
            return response()->json([
                'report' => [
                    'id' => $report->id,
                    'name' => $report->name,
                    'slug' => $report->slug,
                    'status' => $report->status,
                    'timezone' => $report->timezone,
                ],
            ], 201);
        }

        return redirect()->route('reportshq.edit', $report->slug);
    }

    public function addBlock(Request $request, Builder $builder, string $slug): JsonResponse
    {
        $kind = $request->input('kind', 'big_number');
        if (! is_string($kind) || ! in_array($kind, Block::KINDS, true)) {
            return response()->json(['message' => 'Unknown block kind.'], 422);
        }

        $block = $builder->addBlock($this->find($slug), $kind);

        return response()->json(['block' => $block->toSnapshot()], 201);
    }

    public function saveLayout(Request $request, Builder $builder, string $slug): JsonResponse
    {
        $layout = $request->input('layout');

        if (! is_array($layout) || count($layout) > 1000) {
            return response()->json(['message' => 'A layout must be a list of at most 1000 blocks.'], 422);
        }

        $items = [];
        foreach ($layout as $block) {
            if (! is_array($block)) {
                return response()->json(['message' => 'Each layout entry must be an object.'], 422);
            }
            $id = $block['id'] ?? null;
            if (! is_int($id) && ! is_string($id)) {
                return response()->json(['message' => 'Each layout entry requires a scalar id.'], 422);
            }
            $entry = ['id' => $id];
            foreach (['x', 'y', 'w', 'h'] as $coord) {
                if (array_key_exists($coord, $block)) {
                    if (! is_numeric($block[$coord])) {
                        return response()->json(['message' => "Layout '{$coord}' must be numeric."], 422);
                    }
                    $entry[$coord] = (int) $block[$coord];
                }
            }
            $items[] = $entry;
        }

        $rawMoved = $request->input('moved');
        $moved = (is_int($rawMoved) || (is_string($rawMoved) && $rawMoved !== '')) ? $rawMoved : null;

        $packed = $builder->saveLayout($this->find($slug), $items, $moved);

        // The canonical positions, so a client that packed differently corrects
        // itself rather than storing its own answer.
        return response()->json(['layout' => $packed]);
    }

    public function saveBlock(Request $request, Builder $builder, string $slug, int $block): JsonResponse
    {
        $report = $this->find($slug);
        $found = $report->blocks()->whereKey($block)->first();

        if ($found === null) {
            throw new NotFoundHttpException('No such block on this report.');
        }

        $changes = [];
        foreach (['title', 'body', 'query', 'kind'] as $field) {
            if ($request->has($field)) {
                $changes[$field] = $request->input($field);
            }
        }

        if (array_key_exists('kind', $changes) && (! is_string($changes['kind']) || ! in_array($changes['kind'], Block::KINDS, true))) {
            return response()->json(['message' => 'Unknown block kind.'], 422);
        }

        if (array_key_exists('title', $changes) && $changes['title'] !== null) {
            if (! is_string($changes['title']) || mb_strlen($changes['title']) > 200) {
                return response()->json(['message' => 'Block title must be a string of at most 200 characters.'], 422);
            }
        }

        if (array_key_exists('body', $changes) && $changes['body'] !== null) {
            if (! is_string($changes['body']) || mb_strlen($changes['body']) > 10000) {
                return response()->json(['message' => 'Block body must be a string of at most 10000 characters.'], 422);
            }
        }

        if (array_key_exists('query', $changes) && $changes['query'] !== null) {
            if (! is_array($changes['query'])) {
                return response()->json(['message' => 'Block query must be a JSON object or null.'], 422);
            }

            $encodedQuery = json_encode($changes['query']);
            if (! is_string($encodedQuery) || strlen($encodedQuery) > 16384) {
                return response()->json(['message' => 'Block query payload is too large (max 16 KB).'], 422);
            }

            $allowedQueryKeys = [
                'model', 'measure', 'dimension', 'time', 'grain', 'from', 'to',
                'filters', 'limit', 'compare', 'unit', 'currency', 'invert',
            ];
            $query = array_intersect_key($changes['query'], array_flip($allowedQueryKeys));

            if (array_key_exists('unit', $query) && $query['unit'] !== null && (! is_string($query['unit']) || ! in_array($query['unit'], ['number', 'currency'], true))) {
                return response()->json(['message' => "Block query 'unit' must be 'number' or 'currency'."], 422);
            }
            if (array_key_exists('currency', $query) && $query['currency'] !== null && (! is_string($query['currency']) || preg_match('/^[A-Za-z]{3}\z/', trim($query['currency'])) !== 1)) {
                return response()->json(['message' => "Block query 'currency' must be a 3-letter ISO currency code."], 422);
            }
            if (array_key_exists('invert', $query) && $query['invert'] !== null && ! is_bool($query['invert'])) {
                return response()->json(['message' => "Block query 'invert' must be a boolean."], 422);
            }
            if (array_key_exists('filters', $query) && $query['filters'] !== null && (! is_array($query['filters']) || count($query['filters']) > 50)) {
                return response()->json(['message' => 'Block query may carry at most 50 filters.'], 422);
            }

            $changes['query'] = $query;
        }

        $builder->saveBlock($found, $changes);

        return response()->json(['block' => $found->fresh()?->toSnapshot()]);
    }

    public function removeBlock(Builder $builder, string $slug, int $block): JsonResponse
    {
        $found = $this->find($slug)->blocks()->whereKey($block)->first();

        if ($found === null) {
            throw new NotFoundHttpException('No such block on this report.');
        }

        $builder->removeBlock($found);

        return response()->json(['removed' => true]);
    }

    public function publish(Request $request, Builder $builder, string $slug): JsonResponse
    {
        $report = $this->find($slug);

        $builder->publish(
            $report,
            $request->user()?->getAuthIdentifier() === null ? null : (string) $request->user()->getAuthIdentifier(),
        );

        return response()->json(['published' => true, 'at' => $report->fresh()?->published_at?->toIso8601String()]);
    }

    private function find(string $slug): Report
    {
        $report = Report::query()->where('slug', $slug)->first();

        if ($report === null) {
            throw new NotFoundHttpException("No report called '{$slug}'.");
        }

        return $report;
    }
}
