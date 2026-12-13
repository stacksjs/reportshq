import type { RenderedBlock } from './types'

export const COLUMNS = 12
const MAX_Y = 10_000
const MAX_H = 100

/**
 * Settling a grid after somebody moved something.
 *
 * Bounded and jump-based (never loops step-by-step over arbitrary y values),
 * pins the moved block by identity BEFORE sorting, and produces deterministic
 * `(y, x)`-sorted canonical positions.
 */
export function pack<T extends Pick<RenderedBlock, 'x' | 'y' | 'w' | 'h'>>(
  blocks: T[],
  pinned?: number | ((block: T) => boolean),
): T[] {
  const pinnedBlock = typeof pinned === 'function'
    ? blocks.find(pinned)
    : (typeof pinned === 'number' && Number.isInteger(pinned) && pinned >= 0 && pinned < blocks.length)
        ? blocks[pinned]
        : undefined

  const sanitized = blocks.map((block) => {
    const w = clamp(block.w, 1, COLUMNS)
    const x = clamp(block.x, 0, COLUMNS - w)
    const h = clamp(block.h, 1, MAX_H)
    const y = clamp(block.y, 0, MAX_Y)
    return { original: block, block: { ...block, x, y, w, h } }
  })

  const ordered = [...sanitized].sort((a, b) => {
    if (a.block.y !== b.block.y) return a.block.y - b.block.y
    if (a.block.x !== b.block.x) return a.block.x - b.block.x
    return 0
  })

  if (pinnedBlock !== undefined) {
    const idx = ordered.findIndex(entry => entry.original === pinnedBlock)
    if (idx > 0)
      ordered.unshift(...ordered.splice(idx, 1))
  }

  const placed: T[] = []

  for (const { original, block } of ordered) {
    const isPinned = pinnedBlock !== undefined && original === pinnedBlock
    const { x, w, h } = block
    let y = block.y

    // Float up into the highest gap above `y` (skip floating a pinned block above
    // its dropped row when it is placed first so dragging below another block keeps its row).
    if (!isPinned) {
      let ceiling = 0
      for (const other of placed) {
        if (x < other.x + other.w && x + w > other.x && other.y + other.h <= y)
          ceiling = Math.max(ceiling, other.y + other.h)
      }
      y = ceiling
    }

    // Jump straight past any overlapping block in O(n) per block (zero O(y) DoS).
    let moved = true
    while (moved) {
      moved = false
      for (const other of placed) {
        if (overlaps({ x, y, w, h }, other)) {
          y = other.y + other.h
          moved = true
        }
      }
    }

    placed.push({ ...block, x, y, w, h })
  }

  return placed.sort((a, b) => (a.y - b.y) || (a.x - b.x))
}

function overlaps(
  a: { x: number, y: number, w: number, h: number },
  b: { x: number, y: number, w: number, h: number },
): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value))
    return min
  return Math.max(min, Math.min(max, Math.floor(value)))
}
