<?php

declare(strict_types=1);

namespace ReportsHQ\Laravel\Reports;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * A report, as stored in the application's own database.
 *
 * The published snapshot and the draft are the same row: `status` says which
 * one a reader gets, and the blocks are the draft. That is the simplest thing
 * that works while the viewer reads a revision rather than the live blocks,
 * and it is worth being explicit that a viewer reading `$report->blocks` would
 * be reading somebody's unfinished arrangement.
 */
class Report extends Model
{
    use SoftDeletes;

    protected $table = 'reportshq_reports';

    protected $fillable = [
        'name',
        'slug',
        'description',
        'status',
        'published_at',
        'owner_id',
        'timezone',
    ];

    /**
     * Mirrored from the migration's defaults on purpose.
     *
     * A database default only applies on insert, so `Report::create([...])`
     * hands back an object whose status is null until somebody refreshes it,
     * and code that checks it immediately gets the wrong answer. Declaring them
     * here means the object is correct the moment it exists.
     */
    protected $attributes = [
        'status' => 'draft',
        'timezone' => 'UTC',
    ];

    protected function casts(): array
    {
        return [
            'published_at' => 'datetime',
        ];
    }

    public function blocks(): HasMany
    {
        // Grid order, which is reading order: down the page, then across.
        return $this->hasMany(Block::class, 'report_id')->orderBy('y')->orderBy('x');
    }

    public function shares(): HasMany
    {
        return $this->hasMany(Share::class, 'report_id')->latest('id');
    }

    public function schedules(): HasMany
    {
        return $this->hasMany(Schedule::class, 'report_id');
    }

    public function revisions(): HasMany
    {
        return $this->hasMany(Revision::class, 'report_id')->latest('created_at')->latest('id');
    }

    public function isPublished(): bool
    {
        return $this->status === 'published';
    }

    /**
     * The last published revision's blocks, or null when the report has never
     * been published. Use this on public/shared surfaces so unpublished drafts
     * are never leaked.
     *
     * @return list<array<string, mixed>>|null
     */
    public function publishedRevisionBlocks(): ?array
    {
        if (! $this->isPublished()) {
            return null;
        }

        $revision = $this->revisions()
            ->where(static fn ($q) => $q->where('reason', 'publish')->orWhereNull('reason'))
            ->first();

        return $revision?->snapshotBlocks();
    }

    /**
     * The blocks a reader should see.
     *
     * The last published revision, not the live rows. A report is arranged
     * over minutes and read in seconds, and without this every save would be
     * visible to everybody the instant it happened, including the half of a
     * drag that has not landed yet.
     *
     * Falls back to the live blocks only when nothing has ever been published,
     * which is the builder previewing its own draft.
     *
     * @return list<array<string, mixed>>
     */
    public function publishedBlocks(): array
    {
        if ($this->isPublished()) {
            $revision = $this->revisions()
                ->where(static fn ($q) => $q->where('reason', 'publish')->orWhereNull('reason'))
                ->first();

            if ($revision !== null) {
                return $revision->snapshotBlocks();
            }
        }

        return $this->blocks()->get()->map(static fn (Block $block): array => $block->toSnapshot())->all();
    }
}
