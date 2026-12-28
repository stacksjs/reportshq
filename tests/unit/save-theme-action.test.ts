import { describe, expect, it } from 'bun:test'
import SaveThemeAction from '../../app/Actions/Account/SaveThemeAction'

// A form POST as the router hands it over: parsed fields through get(), the
// raw headers, and the request URL.
function post(fields: Record<string, string>, url = 'http://localhost:3000/api/auth/theme', headers: Record<string, string> = {}): any {
  return {
    url,
    method: 'POST',
    headers: new Headers(headers),
    get: (key: string) => fields[key],
  }
}

describe('POST /api/auth/theme (#69)', () => {
  it('stores a catalog theme and sends the browser back to the picker', async () => {
    const res = await SaveThemeAction.handle(post({ scheme: 'dark', theme: 'abyssal-trench' }))
    expect(res.status).toBe(303)
    expect(res.headers.get('location')).toBe('/account#appearance')
    expect(res.headers.get('set-cookie')).toBe('reportshq_theme_dark=abyssal-trench; path=/; max-age=31536000; samesite=lax')
  })

  it('marks the cookie secure over https', async () => {
    const res = await SaveThemeAction.handle(post({ scheme: 'light', theme: 'glacier-mint' }, 'https://reportshq.org/api/auth/theme'))
    expect(res.headers.get('set-cookie')).toEndWith('; secure')
    const proxied = await SaveThemeAction.handle(post({ scheme: 'light', theme: 'glacier-mint' }, undefined, { 'x-forwarded-proto': 'https' }))
    expect(proxied.headers.get('set-cookie')).toEndWith('; secure')
  })

  it('refuses unknown ids, ids from the other scheme, and unknown schemes', async () => {
    for (const fields of [
      { scheme: 'dark', theme: '</style><script>' },
      { scheme: 'dark', theme: 'sunlit-parchment' },
      { scheme: 'sepia', theme: 'abyssal-trench' },
      {},
    ]) {
      const res = await SaveThemeAction.handle(post(fields))
      expect(res.status).toBe(422)
      expect(res.headers.get('set-cookie')).toBeNull()
    }
  })
})
