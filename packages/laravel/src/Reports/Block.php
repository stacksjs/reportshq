<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Reports;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One tile on the grid.
 *
 * `query` is stored as names rather than as resolved objects, so a report
 * written today still opens after somebody renames a measure in the config:
 * it says which name is gone instead of quietly answering a narrower question.
 */
class Block extends Model
{
    public const KINDS = [
        'big_number',
        'line',
        'area',
        'area_stacked',
        'bar',
        'bar_stacked',
        'bar_stacked_100',
        'donut',
        'table',
        'pivot',
        'combo',
        'funnel',
        'heatmap',
        'note',
    ];

    protected $table = 'reportshq_blocks';

    protected $fillable = [
        'report_id',
        'kind',
        'title',
        'query',
        'body',
        'x',
        'y',
        'w',
        'h',
    ];

    protected function casts(): array
    {
        return [
            'query' => 'array',
            'x' => 'integer',
            'y' => 'integer',
            'w' => 'integer',
            'h' => 'integer',
        ];
    }

    public function report(): BelongsTo
    {
        return $this->belongsTo(Report::class, 'report_id');
    }

    /** A note carries prose and asks nothing of the database. */
    public function isNote(): bool
    {
        return $this->kind === 'note';
    }

    /**
     * The block as it goes into a revision.
     *
     * Written out by hand rather than `toArray()`, so a column added later
     * does not silently start appearing in every stored snapshot, and so a
     * snapshot restored from an older version has a knowable shape.
     *
     * @return array<string, mixed>
     */
    public function toSnapshot(): array
    {
        $snapshot = [
            'id' => $this->id,
            'kind' => $this->kind,
            'title' => $this->title,
            'query' => $this->query,
            'body' => $this->body,
            'x' => $this->x,
            'y' => $this->y,
            'w' => $this->w,
            'h' => $this->h,
        ];

        $query = is_array($this->query) ? $this->query : [];
        if (isset($query['unit']) && is_string($query['unit']) && in_array($query['unit'], ['number', 'currency', 'percent'], true)) {
            $snapshot['unit'] = $query['unit'];
        }
        if (isset($query['currency']) && is_string($query['currency']) && preg_match('/^[A-Za-z]{3}\z/', trim($query['currency'])) === 1) {
            $snapshot['currency'] = strtoupper(trim($query['currency']));
        }
        if (array_key_exists('invert', $query) && is_bool($query['invert'])) {
            $snapshot['invert'] = $query['invert'];
        }
        if (isset($query['goal']) && is_array($query['goal']) && isset($query['goal']['value']) && is_numeric($query['goal']['value'])) {
            $snapshot['goal'] = $query['goal'];
        }
        if (isset($query['tab']) && is_string($query['tab']) && trim($query['tab']) !== '') {
            $snapshot['tab'] = trim($query['tab']);
        }
        if (isset($query['mode']) && is_string($query['mode']) && in_array($query['mode'], ['default', 'cohort'], true)) {
            $snapshot['mode'] = $query['mode'];
        }

        return $snapshot;
    }
}
