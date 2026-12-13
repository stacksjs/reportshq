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
        'bar' => 'stacks-bar-chart',
        'donut' => 'stacks-donut-chart',
        'table' => 'stacks-table-chart',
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

        $kind = (string) ($block['kind'] ?? 'note');
        $payload = [
            'kind' => $kind,
            'title' => $block['title'] ?? null,
            'body' => $block['body'] ?? null,
            'series' => $block['series'] ?? [],
            'total' => $block['total'] ?? null,
            'grain' => $block['grain'] ?? null,
            'comparison' => $block['comparison'] ?? null,
            'error' => null,
        ];

        $json = json_encode($payload, JSON_INVALID_UTF8_SUBSTITUTE | JSON_PARTIAL_OUTPUT_ON_ERROR);
        $attributes = ['result' => is_string($json) ? $json : '{}'];

        if ($kind === 'area') {
            $attributes['variant'] = 'area';
        }

        if (($block['title'] ?? '') !== '') {
            $attributes['title'] = (string) $block['title'];
        }

        foreach (['unit', 'currency', 'body'] as $name) {
            if (($block[$name] ?? null) !== null) {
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
        return self::$cachedCss ??= Assets::css()."\n".self::readFile(__DIR__.'/../../resources/dist/reportshq-components.css');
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
