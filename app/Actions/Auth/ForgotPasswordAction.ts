import { Action } from '@stacksjs/actions/runtime'
import { passwordResets } from '@stacksjs/auth'
import { response } from '@stacksjs/router'
import { checkSigninLimits, clientAddress } from '../../Support/signin-limits'

async function readJson(request: any): Promise<Record<string, unknown>> {
  const parsed = request?.jsonBody
  if (parsed && typeof parsed === 'object')
    return parsed as Record<string, unknown>
  try {
    const raw = await request.text()
    if (!raw)
      return {}
    const read = JSON.parse(raw)
    return read && typeof read === 'object' ? read as Record<string, unknown> : {}
  }
  catch {
    return {}
  }
}

export default new Action({
  name: 'ForgotPasswordAction',
  description: 'Send a password reset link with an anti-enumeration response',
  method: 'POST',
  apiResponse: false,

  async handle(request) {
    const payload = await readJson(request)
    const email = String(payload.email ?? '').trim().toLowerCase()
    const sent = { message: 'If that email has an account, a reset link is on its way.' }

    if (!email || !email.includes('@'))
      return response.json(sent)

    const limit = await checkSigninLimits(email, clientAddress(request as any))
    if (!limit.ok) {
      return response.json(
        { message: 'Too many attempts. Try again in a moment.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } },
      )
    }

    try {
      await passwordResets(email).sendEmail()
    }
    catch (error) {
      console.error('[auth] password reset send failed:', (error as Error).message)
    }

    return response.json(sent)
  },
})
