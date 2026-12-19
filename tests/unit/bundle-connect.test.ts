import { expect, it } from 'bun:test'
import { bundleLink, inviteBundle } from '../../app/Hq/bundle'

it('keeps the approval opt-in and the account address out of the confirmation URL', async () => {
  expect(await inviteBundle(false, 123, 'project')).toBeUndefined()
  expect(await inviteBundle('true', 123, 'project')).toBeUndefined()
  const email = 'owner@example.org'
  const link = new URL(bundleLink(email, 'project', 'af'.repeat(32)))
  expect(link.origin + link.pathname).toBe('https://hqorgs.com/activate')
  expect(link.search).toBe('')
  expect(link.hash.startsWith('#reportshq.')).toBe(true)
  expect(link.href).not.toContain(email)
  expect(() => bundleLink('a@a.org,b@b.org', 'project', 'af'.repeat(32))).toThrow()
  expect(() => bundleLink(email, 'project', '')).toThrow()
})
