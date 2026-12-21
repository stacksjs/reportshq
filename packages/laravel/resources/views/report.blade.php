{{--
    A report, read.

    Read only on purpose, and first: a report that renders correctly and cannot
    be edited is worth more than a builder producing numbers nobody trusts.

    The grid is the same twelve columns the stored layout uses, so what a
    builder drags is what a reader sees. Below the breakpoint the blocks stack
    in reading order rather than compressing to eighty pixels each, which turns
    every title into three clipped letters.
--}}
@extends('reportshq::layout', ['title' => $report->name])

@section('content')
    <header class="rhq-header">
        <h1>{{ $report->name }}</h1>

        @if ($report->description)
            <p class="rhq-lede">{{ $report->description }}</p>
        @endif

        @php($fromVal = is_string(request()->query('from')) ? trim((string) request()->query('from')) : '')
        @php($toVal = is_string(request()->query('to')) ? trim((string) request()->query('to')) : '')
        @php($presetVal = is_string($preset ?? request()->query('preset')) ? trim((string) ($preset ?? request()->query('preset'))) : '')
        @php($rangeQuery = array_filter(['from' => $fromVal, 'to' => $toVal, 'preset' => ($fromVal === '' && $toVal === '') ? $presetVal : ''], static fn (string $v): bool => $v !== ''))
        @php($presets = ['7d' => '7d', '30d' => '30d', '90d' => '90d', 'mtd' => 'MTD', 'qtd' => 'QTD', 'ytd' => 'YTD'])
        <div class="rhq-presets" role="group" aria-label="Date presets">
            @foreach ($presets as $pKey => $pLabel)
                <a href="{{ url()->current() }}?preset={{ $pKey }}" class="rhq-preset-btn" data-active="{{ ($fromVal === '' && $toVal === '' && $presetVal === $pKey) ? 'true' : 'false' }}">{{ $pLabel }}</a>
            @endforeach
        </div>
        <div class="rhq-toolbar">
            <form method="get" action="{{ url()->current() }}" class="rhq-range-form">
                <label>
                    <span>From</span>
                    <input type="date" name="from" value="{{ $fromVal }}">
                </label>
                <label>
                    <span>To</span>
                    <input type="date" name="to" value="{{ $toVal }}">
                </label>
                <button type="submit" class="rhq-button rhq-button-primary">Apply</button>
                @if ($rangeQuery !== [])
                    <a href="{{ url()->current() }}" class="rhq-button">Clear</a>
                @endif
            </form>

            <p class="rhq-downloads">
                <span>Download</span>
                <a href="{{ route('reportshq.download', array_merge(['slug' => $report->slug, 'format' => 'csv'], $rangeQuery)) }}">CSV</a>
                <a href="{{ route('reportshq.download', array_merge(['slug' => $report->slug, 'format' => 'xlsx'], $rangeQuery)) }}">XLSX</a>
            </p>
        </div>

        @if ($report->isPublished() && $report->published_at)
            <p class="rhq-meta">Published {{ $report->published_at->format('j M Y') }} &middot; {{ $report->timezone }}</p>
        @else
            <p class="rhq-meta rhq-warn">Not published. This is the draft.</p>
        @endif
    </header>

    @if (empty($blocks))
        <div class="rhq-empty rhq-empty-page">
            <h2>An empty report</h2>
            <p>Nothing has been added to this one yet.</p>
        </div>
    @else
        <div class="rhq-grid">
            @foreach ($blocks as $block)
                <div class="rhq-cell"
                     style="--x: {{ ($block['x'] ?? 0) + 1 }}; --y: {{ ($block['y'] ?? 0) + 1 }}; --w: {{ $block['w'] ?? 4 }}; --h: {{ $block['h'] ?? 4 }}">
                    {!! ReportsHQ\Laravel\Charts\Elements::render($block) !!}
                </div>
            @endforeach
        </div>
    @endif
@endsection
