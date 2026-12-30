/**
 * Every web icon is public/favicon.svg. ReportsHQ ships no native app (see
 * AGENTS.md, "Known upstream state"), so the SVG is the one source: the three
 * ascending bars on the accent tile. favicon.ico, apple-touch-icon.png and the
 * two manifest icons are rendered from it, so a browser tab, a home screen and
 * an installed app show one mark in one set of colours.
 */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'

const ROOT = join(import.meta.dir, '../..')
const read = (path: string): Buffer => readFileSync(join(ROOT, path))

interface Png { width: number, height: number, channels: number, pixels: Buffer }

/** An 8-bit, non-interlaced RGB or RGBA PNG, unfiltered into raw rows. */
function decodePng(file: Buffer): Png {
  let offset = 8
  let width = 0
  let height = 0
  let channels = 0
  const data: Buffer[] = []
  while (offset < file.length) {
    const length = file.readUInt32BE(offset)
    const type = file.toString('ascii', offset + 4, offset + 8)
    const body = file.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      width = body.readUInt32BE(0)
      height = body.readUInt32BE(4)
      channels = ({ 2: 3, 6: 4 } as Record<number, number>)[body[9]!] ?? 0
    }
    if (type === 'IDAT')
      data.push(body)
    offset += length + 12
  }
  const raw = inflateSync(Buffer.concat(data))
  const stride = width * channels
  const pixels = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!
    for (let x = 0; x < stride; x++) {
      const value = raw[y * (stride + 1) + 1 + x]!
      const left = x >= channels ? pixels[y * stride + x - channels]! : 0
      const up = y > 0 ? pixels[(y - 1) * stride + x]! : 0
      const upLeft = x >= channels && y > 0 ? pixels[(y - 1) * stride + x - channels]! : 0
      const paeth = (): number => {
        const p = left + up - upLeft
        const [pa, pb, pc] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - upLeft)]
        return pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft
      }
      const predicted = [0, left, up, (left + up) >> 1, filter === 4 ? paeth() : 0][filter]!
      pixels[y * stride + x] = (value + predicted) & 0xFF
    }
  }
  return { width, height, channels, pixels }
}

/** The colour at a point given in the SVG's 32-unit viewBox. */
function colorAt(png: Png, u: number, v: number): { hex: string, alpha: number } {
  const x = Math.round(u / 32 * (png.width - 1))
  const y = Math.round(v / 32 * (png.height - 1))
  const at = (y * png.width + x) * png.channels
  const hex = `#${[...png.pixels.subarray(at, at + 3)].map(value => value.toString(16).padStart(2, '0')).join('')}`
  return { hex, alpha: png.channels === 4 ? png.pixels[at + 3]! : 255 }
}

/** A white bar at `opacity` over the tile, as the browser composites it. */
function over(tile: string, opacity: number): string {
  const channels = [1, 3, 5].map(i => Number.parseInt(tile.slice(i, i + 2), 16))
  return `#${channels.map(c => Math.round(c * (1 - opacity) + 255 * opacity).toString(16).padStart(2, '0')).join('')}`
}

const svg = read('public/favicon.svg').toString()
const tile = svg.match(/<rect width="32" height="32" rx="7" fill="(#[0-9a-f]{6})" \/>/)?.[1] ?? ''

/** One sample per part of the mark, in viewBox units, and what it should be. */
const SAMPLES = [
  { name: 'tile', u: 16, v: 2, hex: tile },
  { name: 'gap between bars', u: 12.25, v: 8, hex: tile },
  { name: 'short bar', u: 8.5, v: 24, hex: over(tile, 0.5) },
  { name: 'middle bar', u: 16, v: 20, hex: over(tile, 0.75) },
  { name: 'tall bar', u: 23.5, v: 16, hex: '#ffffff' },
]

/** Within one step per channel, for the ICO frames' own rounding. */
function near(a: string, b: string): boolean {
  return [1, 3, 5].every(i => Math.abs(Number.parseInt(a.slice(i, i + 2), 16) - Number.parseInt(b.slice(i, i + 2), 16)) <= 1)
}

function expectMark(png: Png): void {
  for (const sample of SAMPLES) {
    const { hex, alpha } = colorAt(png, sample.u, sample.v)
    expect({ part: sample.name, near: near(hex, sample.hex), alpha }).toEqual({ part: sample.name, near: true, alpha: 255 })
  }
}

function icoFrames(ico: Buffer): Array<{ size: number, png: Png }> {
  return Array.from({ length: ico.readUInt16LE(4) }, (_, i) => {
    const entry = 6 + i * 16
    const length = ico.readUInt32LE(entry + 8)
    const offset = ico.readUInt32LE(entry + 12)
    return { size: ico[entry] || 256, png: decodePng(ico.subarray(offset, offset + length)) }
  })
}

describe('the web icons are favicon.svg', () => {
  test('favicon.svg is the accent tile with three white bars, fixed rather than themed', () => {
    expect(tile).toBe('#3a4fd0')
    expect(svg).toContain('<rect x="6" y="18" width="5" height="9" rx="1.5" fill="#ffffff" opacity="0.5" />')
    expect(svg).toContain('<rect x="13.5" y="12" width="5" height="15" rx="1.5" fill="#ffffff" opacity="0.75" />')
    expect(svg).toContain('<rect x="21" y="5" width="5" height="22" rx="1.5" fill="#ffffff" />')
    expect(svg).not.toContain('prefers-color-scheme')
  })

  test('favicon.ico carries 16, 32, 48 and 64 pixel frames of the same mark', () => {
    const frames = icoFrames(read('public/favicon.ico'))
    expect(frames.map(frame => frame.size).sort((a, b) => a - b)).toEqual([16, 32, 48, 64])
    for (const frame of frames.filter(f => f.size >= 32)) {
      expectMark(frame.png)
      expect(colorAt(frame.png, 0, 0).alpha).toBe(0)
    }
  })

  test('the home screen icon is the full-bleed tile, for iOS to round', () => {
    const touch = decodePng(read('public/apple-touch-icon.png'))
    expect({ width: touch.width, height: touch.height }).toEqual({ width: 180, height: 180 })
    expectMark(touch)
    expect(colorAt(touch, 0, 0)).toEqual({ hex: tile, alpha: 255 })
    expect(colorAt(touch, 32, 32)).toEqual({ hex: tile, alpha: 255 })
  })

  test('the manifest icons are the rounded tile with clear corners', () => {
    const manifest = JSON.parse(read('public/site.webmanifest').toString()) as { theme_color: string, icons: Array<{ src: string, sizes: string }> }
    expect(manifest.theme_color).toBe(tile)
    expect(manifest.icons.map(icon => icon.src)).toEqual(['/favicon.svg', '/icon-192.png', '/icon-512.png'])
    for (const size of [192, 512]) {
      const icon = decodePng(read(`public/icon-${size}.png`))
      expect({ width: icon.width, height: icon.height }).toEqual({ width: size, height: size })
      expectMark(icon)
      expect(colorAt(icon, 0, 0).alpha).toBe(0)
      expect(colorAt(icon, 32, 32).alpha).toBe(0)
    }
  })
})
