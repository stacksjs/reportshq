import { Action } from '@stacksjs/actions/runtime'
import { passwordResets } from '@stacksjs/auth'
import { response } from '@stacksjs/router'
import { PASSWORD_MIN_LENGTH, PASSWORD_TOO_SHORT_MESSAGE } from '../../Support/password-rule'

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
  name: 'ResetPasswordAction',
  description: 'Consume a password reset link and revoke existing sessions',
  method: 'POST',
  apiResponse: false,

  async handle(request) {
    const payload = await readJson(request)
    const email = String(payload.email ?? '').trim().toLowerCase()
    const token = String(payload.token ?? '').trim()
    const password = String(payload.password ?? '')

    if (!email || !token)
      return response.json({ message: 'That reset link is not valid.' }, 422)

    if (password.length < PASSWORD_MIN_LENGTH)
      return response.json({ message: PASSWORD_TOO_SHORT_MESSAGE }, 422)

    try {
      const result = await passwordResets(email).resetPassword(token, password)
      if (!result.success)
        return response.json({ message: result.message || 'That reset link is not valid or has expired.' }, 422)

      return response.json({ reset: true })
    }
    catch (error) {
      return response.json({ message: (error as Error).message }, 422)
    }
  },
})
