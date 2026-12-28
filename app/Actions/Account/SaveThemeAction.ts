import { Action } from '@stacksjs/actions'
import { isThemeId, themeCookie } from '../../Support/web-theme'

/**
 * Store a Rex theme for one scheme (stacksjs/reportshq#69).
 *
 * The account page's swatch cards are buttons in a plain form, so this answers
 * a form POST with a redirect back to the picker. Plain HTML keeps the picker
 * working after an stx router swap, where client handlers can stop firing.
 *
 * The theme is a display preference stored in a cookie, so it needs no
 * session. The route's `same-origin` middleware stops another site from
 * re-theming a visitor.
 */
export default new Action({
  name: 'SaveThemeAction',
  description: 'Save the light or dark Rex theme for the web app',
  method: 'POST',
  apiResponse: false,

  async handle(request) {
    const scheme = String(request.get('scheme') ?? '')
    const id = String(request.get('theme') ?? '')
    if ((scheme !== 'light' && scheme !== 'dark') || !isThemeId(scheme, id))
      return new Response('Unknown theme', { status: 422 })

    // Secure when the request came over https, directly or through the proxy,
    // so local dev on http still keeps the cookie.
    const secure = request.headers.get('x-forwarded-proto') === 'https' || request.url.startsWith('https://')
    return new Response(null, {
      status: 303,
      headers: {
        'Location': '/account#appearance',
        'Set-Cookie': themeCookie(scheme, id, secure),
      },
    })
  },
})
