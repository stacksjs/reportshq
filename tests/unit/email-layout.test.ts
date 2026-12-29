/**
 * The HQ email layout: resources/components/Email/EmailLayout.stx.
 *
 * The email renderer resolves components from resources/components/Email
 * before the framework defaults, so this one file restyles every email the
 * app sends, the framework's password-changed, reset and welcome mails
 * included. It is the framework layout verbatim apart from the brand header
 * (the HQ lockup in place of the accent dot) and the bullet indent. These
 * tests pin both halves: the copy has not drifted from the installed
 * framework layout, and a real render carries the lockup.
 */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { template } from '@stacksjs/email'

const ROOT = join(import.meta.dir, '../..')
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8')
const OURS = read('resources/components/Email/EmailLayout.stx')
const FRAMEWORK = read('node_modules/@stacksjs/defaults/resources/components/Email/EmailLayout.stx')

// The lines the lockup replaces: the accent dot and the plain brand name.
const REPLACED = [
  '<span style="display:inline-block;width:9px;height:9px;border-radius:5px;background-color:{{ accent }};vertical-align:middle;margin-right:9px;"></span>',
  '@if(brandUrl)',
  '<a class="email-brand-name" href="{{ brandUrl }}" style="color:#18181b;text-decoration:none;font-size:15px;font-weight:600;letter-spacing:-0.01em;vertical-align:middle;font-family:{{ fontStack }};">{{ brand }}</a>',
  '@else',
  '<span class="email-brand-name" style="color:#18181b;font-size:15px;font-weight:600;letter-spacing:-0.01em;vertical-align:middle;font-family:{{ fontStack }};">{{ brand }}</span>',
  '@endif',
  // The framework compares `accentBar === true`, but stx passes `"true"`.
  'const accentBar = props.accentBar === true',
  'accentBar?: boolean',
  'badgeTone?: \'neutral\' | \'info\' | \'success\' | \'warning\' | \'error\'',
]

describe('the copy of the framework layout', () => {
  test('keeps every framework line except the brand header it replaces', () => {
    // A framework bump that changes the layout fails here, so the copy is
    // re-synced instead of silently shipping last year's layout.
    const ours = new Set(OURS.split('\n').map(line => line.trim()))
    const missing = FRAMEWORK.split('\n').map(line => line.trim())
      .filter(line => line && !ours.has(line) && !REPLACED.includes(line))
    expect(missing).toEqual([])
  })
})

describe('the HQ lockup', () => {
  test('the mark is a 128px PNG, since mail clients do not render SVG', () => {
    const png = readFileSync(join(ROOT, 'public/email-mark.png'))
    expect([...png.subarray(1, 4)].map(b => String.fromCharCode(b)).join('')).toBe('PNG')
    expect(png.readUInt32BE(16)).toBe(128)
    expect(png.readUInt32BE(20)).toBe(128)
  })

  test('a framework email renders the mark, the name and the HQ chip', async () => {
    const { html } = await template('password-changed', {
      variables: { appName: 'ReportsHQ', appUrl: 'https://reportshq.org', changedAt: 'now' },
      inline: true,
    })
    expect(html).toContain('src="https://reportshq.org/email-mark.png"')
    expect(html).toMatch(/class="email-brand-name"[^>]*>Reports</)
    expect(html).toMatch(/class="email-brand-chip"[^>]*>HQ</)
    expect(html).not.toContain('width:9px;height:9px;border-radius:5px')
  })

  test('the bullets sit 30px in, past the 20px the templates set inline', async () => {
    const { html } = await template('password-changed', {
      variables: { appName: 'ReportsHQ', appUrl: 'https://reportshq.org', changedAt: 'now' },
      inline: true,
    })
    // The inliner puts the !important rule on the element; it beats the
    // template's own `padding:0 0 0 20px` wherever it lands.
    expect(html).toMatch(/<ul class="email-list" style="[^"]*padding-left:30px !important/)
    expect(OURS).toContain('\'.email-list { padding-left: 30px !important; }\',')
  })

  test('an interpolated accentBar draws the bar the framework drops', async () => {
    const { html } = await template('notification', {
      variables: { appName: 'ReportsHQ', appUrl: 'https://reportshq.org', level: 'error', title: 'Disk almost full', message: 'x' },
      inline: true,
    })
    expect(html).toMatch(/height:3px;[^"]*background-color:#/)
  })

  test('the app\'s own emails use the layout too, so they carry the lockup', async () => {
    for (const name of ['password-reset', 'subscription-confirmation']) {
      const source = read(`resources/emails/${name}.stx`)
      expect({ name, layout: /<EmailLayout\s/.test(source) && !source.includes('<!DOCTYPE') }).toEqual({ name, layout: true })
      const { html } = await template(name, { variables: { appName: 'ReportsHQ', appUrl: 'https://reportshq.org' }, inline: true })
      expect({ name, chip: /class="email-brand-chip"[^>]*>HQ</.test(html) }).toEqual({ name, chip: true })
      // An attribute that opens with an interpolation is not evaluated; the
      // digest's subject once arrived in inboxes as raw braces.
      expect({ name, raw: /&#123;|\{\{/.test(html) }).toEqual({ name, raw: false })
    }
  })

  test('a bare-host app URL still gives an absolute logo and link', async () => {
    // Several apps fall back to `stacks.localhost`-style URLs with no scheme.
    const { html } = await template('password-changed', { variables: { appName: 'ReportsHQ', appUrl: 'reportshq.org' }, inline: true })
    expect(html).toContain('src="https://reportshq.org/email-mark.png"')
    expect(html).toContain('href="https://reportshq.org" style="text-decoration:none')
  })

  test('a header that links deeper still loads the mark from the site root', () => {
    expect(OURS).toContain('const siteOrigin = /^https?:\\/\\/[^/?#]+/i.exec(siteUrl)?.[0] || siteUrl')
    const origin = /^https?:\/\/[^/?#]+/i.exec('https://reportshq.org/dashboard/keys?x=1')?.[0]
    expect(origin).toBe('https://reportshq.org')
  })

  test('the chip turns dark with the rest of the card', () => {
    expect(OURS).toContain('\'  .email-brand-chip { background-color: #27272a !important;')
    expect(OURS).toContain('\'[data-ogsc] .email-brand-chip { background-color: #27272a !important;')
  })
})
