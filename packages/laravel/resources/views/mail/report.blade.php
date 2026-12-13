{{--
    The email.

    Headline numbers only, as text. An email client renders a fraction of the
    CSS a browser does and blocks most images, so a chart in here is either a
    tracking pixel by another name or a broken box; the attachment carries the
    detail and the link carries the rest.
--}}
@php($esc = static fn (?string $text): string => preg_replace('/([\\\\`*_{}\[\]()#+\-.!|>])/', '\\\$1', trim((string) ($text ?? ''))) ?? '')
@php($escInline = static fn (?string $text): string => $esc(preg_replace('/[\r\n]+/', ' ', (string) ($text ?? '')) ?? ''))
<x-mail::message>
# {{ $escInline($report->name) }}

@if ($report->description)
{{ $esc($report->description) }}
@endif

@php($shown = 0)
@foreach ($blocks as $block)
@if (($block['error'] ?? null) === null)
@if (($block['kind'] ?? null) === 'note' && ! empty($block['body']))
@php($shown++)
{{ $esc($block['body']) }}

@elseif (isset($block['total']) && $block['total'] !== null)
@php($shown++)
@php($label = $escInline(($block['title'] ?? '') !== '' ? (string) $block['title'] : ucfirst(str_replace('_', ' ', (string) ($block['kind'] ?? 'Total')))))
@php($formatted = (($block['unit'] ?? null) === 'currency') ? ReportsHQ\Laravel\Charts\Format::money($block['total'], (string) ($block['currency'] ?? 'USD')) : ReportsHQ\Laravel\Charts\Format::compact($block['total']))
**{{ $label }}:** {{ $formatted }}

@endif
@endif
@endforeach

@if ($shown === 0)
No headline figures were available for this run. See the attached export for full detail.
@endif

@php($broken = collect($blocks)->filter(fn ($b) => ($b['error'] ?? null) !== null)->count())

@if ($broken > 0)
{{ $broken }} block(s) could not be calculated. Open the report to see why.
@endif

Numbers are for {{ $report->timezone }}.
</x-mail::message>
