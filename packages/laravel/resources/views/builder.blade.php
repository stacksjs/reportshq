{{--
    Arranging a report.

    Drag a block to move it, drag its corner to resize, arrow keys to nudge.
    Every gesture writes through the same endpoint and the server answers with
    the canonical layout, so the browser's optimistic packing is corrected
    rather than trusted.
--}}
@extends('reportshq::layout', ['title' => $report->name.' - editing'])

@section('content')
    <header class="rhq-header rhq-header-bar">
        <div>
            <h1>{{ $report->name }}</h1>
            <p class="rhq-meta">
                <span id="rhq-state" role="status" aria-live="polite">Saved</span>
                <span id="rhq-drafted" class="rhq-warn" @if ($report->isPublished()) hidden @endif>Not published</span>
            </p>
        </div>

        <div class="rhq-actions">
            <a class="rhq-button" href="{{ route('reportshq.show', $report->slug) }}">View</a>
            <button type="button" class="rhq-button rhq-button-primary" id="rhq-publish">Publish</button>
        </div>
    </header>

    <div class="rhq-builder">
        <aside class="rhq-palette">
            <p class="rhq-palette-title">Add a block</p>

            @foreach ($choices['kinds'] as $kind)
                <button type="button" class="rhq-add" data-kind="{{ $kind }}">
                    {{ ucfirst(str_replace('_', ' ', $kind)) }}
                </button>
            @endforeach

            <p class="rhq-hint">
                Drag a block to move it, drag its bottom right corner to resize. Arrow keys move the
                selected block and Delete removes it.
            </p>

            <p class="rhq-hint rhq-hint-narrow">
                Arranging needs a wider screen. Below is the report as it stands, and you can still add
                blocks and publish from here.
            </p>
        </aside>

        <section>
            @if (empty($blocks))
                <div class="rhq-empty rhq-empty-page">
                    <h2>An empty grid</h2>
                    <p>Add a block from the left. Every block reads this application's own data, so it
                       shows real numbers straight away.</p>
                </div>
            @else
                <div id="rhq-grid" class="rhq-grid rhq-grid-editing">
                    @foreach ($blocks as $block)
                        <article class="rhq-cell rhq-tile"
                                 tabindex="0"
                                 data-id="{{ $block['id'] }}"
                                 data-kind="{{ $block['kind'] }}"
                                 data-title="{{ $block['title'] ?? '' }}"
                                 data-body="{{ $block['body'] ?? '' }}"
                                 data-unit="{{ $block['unit'] ?? 'number' }}"
                                 data-currency="{{ $block['currency'] ?? 'USD' }}"
                                 data-goal="{{ json_encode($block['goal'] ?? null) }}"
                                 data-x="{{ $block['x'] }}" data-y="{{ $block['y'] }}"
                                 data-w="{{ $block['w'] }}" data-h="{{ $block['h'] }}"
                                 data-query="{{ json_encode($block['query'] ?? new stdClass) }}"
                                 style="--x: {{ $block['x'] + 1 }}; --y: {{ $block['y'] + 1 }}; --w: {{ $block['w'] }}; --h: {{ $block['h'] }}"
                                 aria-label="{{ $block['title'] ?: ucfirst(str_replace('_', ' ', $block['kind'])) }}, column {{ $block['x'] }}, row {{ $block['y'] }}">
                            {!! ReportsHQ\Laravel\Charts\Elements::render($block) !!}
                            <button type="button" class="rhq-resize" aria-label="Resize block"></button>
                        </article>
                    @endforeach
                </div>
            @endif
        </section>

        <aside class="rhq-panel" id="rhq-panel" hidden>
            <div class="rhq-panel-head">
                <p class="rhq-palette-title" id="rhq-panel-kind">Block</p>
                <button type="button" class="rhq-icon" id="rhq-close" aria-label="Close">&times;</button>
            </div>

            <label class="rhq-field">
                <span>Title</span>
                <input type="text" id="rhq-title" autocomplete="off">
            </label>

            <label class="rhq-field" id="rhq-body-field" hidden>
                <span>Text</span>
                <textarea id="rhq-body" rows="4"></textarea>
            </label>

            <div class="rhq-query">
                <label class="rhq-field">
                    <span>Measure</span>
                    <select id="rhq-measure"></select>
                </label>

                <label class="rhq-field">
                    <span>Group by</span>
                    <select id="rhq-dimension"></select>
                </label>

                <label class="rhq-field" id="rhq-dimension2-field" hidden>
                    <span>Column group (Pivot)</span>
                    <select id="rhq-dimension2"></select>
                </label>

                <label class="rhq-field">
                    <span>Over time</span>
                    <select id="rhq-time"></select>
                </label>

                <label class="rhq-field" id="rhq-grain-field">
                    <span>Bucket</span>
                    <select id="rhq-grain"></select>
                </label>

                <label class="rhq-field">
                    <span>Sort</span>
                    <select id="rhq-sort">
                        <option value="">Default</option>
                        <option value="value_desc">Highest first</option>
                        <option value="value_asc">Lowest first</option>
                        <option value="label_asc">Label A to Z</option>
                        <option value="label_desc">Label Z to A</option>
                    </select>
                </label>

                <label class="rhq-field">
                    <span>Top-N limit</span>
                    <input type="number" id="rhq-limit" min="1" max="500" placeholder="All">
                </label>

                <label class="rhq-field rhq-check-field">
                    <input type="checkbox" id="rhq-other">
                    <span>Group tail as Other</span>
                </label>

                <label class="rhq-field">
                    <span>Format</span>
                    <select id="rhq-unit">
                        <option value="number">Number</option>
                        <option value="currency">Currency</option>
                        <option value="percent">Percent</option>
                    </select>
                </label>

                <label class="rhq-field">
                    <span>Compare</span>
                    <select id="rhq-compare">
                        <option value="">Off</option>
                        <option value="previous">Previous period</option>
                        <option value="mom">Month over month</option>
                        <option value="yoy">Year over year</option>
                    </select>
                </label>

                <label class="rhq-field rhq-check-field">
                    <input type="checkbox" id="rhq-cumulative">
                    <span>Cumulative total</span>
                </label>

                <label class="rhq-field">
                    <span>Rolling window</span>
                    <input type="number" id="rhq-rolling" min="2" max="90" placeholder="Off">
                </label>

                <label class="rhq-field">
                    <span>Goal target</span>
                    <input type="number" id="rhq-goal" step="any" placeholder="None">
                </label>

                <label class="rhq-field">
                    <span>Goal label</span>
                    <input type="text" id="rhq-goal-label" maxlength="60" placeholder="Target">
                </label>
            </div>

            <button type="button" class="rhq-button rhq-button-primary" id="rhq-save">Save block</button>
            <button type="button" class="rhq-button rhq-button-danger" id="rhq-remove">Remove this block</button>
        </aside>
    </div>

    <script id="rhq-choices" type="application/json">@json($choices)</script>
    <script>{!! ReportsHQ\Laravel\Charts\Assets::builderScript() !!}</script>
@endsection
