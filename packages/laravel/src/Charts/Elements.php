<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Charts;

/**
 * A block, as a custom element.
 *
 * The charts are stx components, compiled to web components and shipped as a
 * bundle. This is the whole of the PHP side: pick the tag, hand it the block as
 * JSON, and let the component draw.
 *
 * What this replaces is the point of it. Before, the same charts existed twice:
 * once in stx for the hosted product and once in PHP here, with the geometry
 * ported by hand. Two implementations of one curve is a promise to keep them
 * agreeing forever, and the second one is always the one that drifts. Now the
 * component is written once and this file chooses a tag.
 */
final class Elements
{
    /** Block kind to the element the bundle registers. */
    private const TAGS = [
        'big_number' => 'stacks-big-number',
        'line' => 'stacks-line-chart',
        'area' => 'stacks-line-chart',
        'area_stacked' => 'stacks-line-chart',
        'bar' => 'stacks-bar-chart',
        'bar_stacked' => 'stacks-bar-chart',
        'bar_stacked_100' => 'stacks-bar-chart',
        'donut' => 'stacks-donut-chart',
        'table' => 'stacks-table-chart',
        'pivot' => 'stacks-pivot-table',
        'combo' => 'stacks-combo-chart',
        'funnel' => 'stacks-funnel-chart',
        'heatmap' => 'stacks-heatmap-chart',
        'note' => 'stacks-text-block',
    ];

    private static ?string $cachedScript = null;

    private static ?string $cachedCss = null;

    public static function tag(string $kind): string
    {
        return self::TAGS[$kind] ?? 'stacks-text-block';
    }

    /**
     * The element for one rendered block.
     *
     * The payload rides in an attribute rather than a script tag. An object
     * property deserializes from its attribute, so the element is complete the
     * moment the parser reaches it: no second pass to hydrate, and a block is
     * readable in view-source, which is where somebody looks when a number
     * seems wrong.
     */
    public static function render(array $block): string
    {
        if (($block['error'] ?? null) !== null && (string) $block['error'] !== '') {
            $title = trim((string) ($block['title'] ?? ''));
            $heading = $title !== ''
                ? '<figcaption class="rhq-error-title">'.htmlspecialchars($title, ENT_QUOTES, 'UTF-8').'</figcaption>'
                : '';
            $message = htmlspecialchars((string) $block['error'], ENT_QUOTES, 'UTF-8');

            return '<figure class="rhq-error" role="status">'.$heading.'<p class="rhq-error-message">'.$message.'</p></figure>';
        }

        $kind = is_string($block['kind'] ?? null) ? $block['kind'] : 'note';
        $attributes = [];

        if (is_scalar($block['id'] ?? null) && (string) $block['id'] !== '') {
            $attributes['data-block-id'] = (string) $block['id'];
        }

        if ($kind !== 'note') {
            $payload = [
                'kind' => $kind,
                'title' => is_scalar($block['title'] ?? null) ? (string) $block['title'] : null,
                'body' => is_scalar($block['body'] ?? null) ? (string) $block['body'] : null,
                'series' => is_array($block['series'] ?? null) ? $block['series'] : [],
                'total' => $block['total'] ?? null,
                'grain' => is_string($block['grain'] ?? null) ? $block['grain'] : null,
                'comparison' => is_array($block['comparison'] ?? null) ? $block['comparison'] : null,
                'error' => null,
            ];

            foreach (['goal', 'mode', 'thresholds', 'columns', 'tableRows', 'pivot', 'queryMeta'] as $extraKey) {
                if (array_key_exists($extraKey, $block) && $block[$extraKey] !== null) {
                    $payload[$extraKey] = $block[$extraKey];
                }
            }

            $json = json_encode($payload, JSON_INVALID_UTF8_SUBSTITUTE | JSON_PARTIAL_OUTPUT_ON_ERROR);
            $attributes['result'] = is_string($json) ? $json : '{}';
        }

        if ($kind === 'area') {
            $attributes['variant'] = 'area';
        } elseif ($kind === 'area_stacked') {
            $attributes['variant'] = 'area_stacked';
        } elseif ($kind === 'bar_stacked') {
            $attributes['variant'] = 'stacked';
        } elseif ($kind === 'bar_stacked_100') {
            $attributes['variant'] = 'stacked_100';
        }

        if (is_scalar($block['title'] ?? null) && (string) $block['title'] !== '') {
            $attributes['title'] = (string) $block['title'];
        }

        foreach (['unit', 'currency', 'body', 'mode'] as $name) {
            if (is_scalar($block[$name] ?? null)) {
                $attributes[$name] = (string) $block[$name];
            }
        }

        if (($block['invert'] ?? false) === true) {
            $attributes['invert'] = 'true';
        }

        $rendered = '';

        foreach ($attributes as $name => $value) {
            $rendered .= sprintf(' %s="%s"', $name, htmlspecialchars($value, ENT_QUOTES, 'UTF-8'));
        }

        $tag = self::tag($kind);

        return "<{$tag}{$rendered}></{$tag}>";
    }

    /** The bundle, inlined. One request, and no asset pipeline to configure. */
    public static function script(): string
    {
        return self::$cachedScript ??= self::readFile(__DIR__.'/../../resources/dist/reportshq.js');
    }

    public static function css(): string
    {
        // Load component stylesheet first so host/reportshq.css token overrides win.
        return self::$cachedCss ??= self::readFile(__DIR__.'/../../resources/dist/reportshq-components.css')."\n".Assets::css();
    }

    private static function readFile(string $path): string
    {
        if (! is_file($path)) {
            return '';
        }

        $contents = file_get_contents($path);

        return is_string($contents) ? $contents : '';
    }
}
