import { createCipheriv, randomBytes } from 'node:crypto'

const issuer = 'reportshq'

// Only called after Buddy's terminal confirmation and the authenticated project grant.
// The bearer proof goes to the account inbox, never to the browser or CLI response.
export function bundleLink(email: string, project: string, secret: string, now = Date.now()) {
  if (!/^[a-f0-9]{64}$/.test(secret) || !project || !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(email) || email.length > 254)
    throw new Error('Invalid bundle context')
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(secret, 'hex'), nonce)
  cipher.setAAD(Buffer.from(`hq-bundle:v1:${issuer}`))
  const payload = JSON.stringify({ email, project, issued: now })
  const proof = Buffer.concat([nonce, cipher.update(payload), cipher.final(), cipher.getAuthTag()])
  return `https://hqorgs.com/activate#${issuer}.${proof.toString('base64url')}`
}

export async function inviteBundle(requested: unknown, userId: number, project: string) {
  if (requested !== true)
    return undefined
  try {
    const { db } = await import('@stacksjs/database')
    const user = await db.selectFrom('users').select(['email']).where('id', '=', userId).executeTakeFirst()
    const email = String(user?.email ?? '').trim()
    const url = bundleLink(email, project, process.env.HQ_BUNDLE_SECRET ?? '')
    const { mail } = await import('@stacksjs/email')
    const sent = await mail.send({
      to: email,
      subject: 'Confirm your Stacks HQ bundle',
      text: [
        'A Buddy connection requested a Stacks bundle check for this address.',
        'Confirm within 15 minutes to apply 20% off eligible monthly base fees for 12 months across two or more HQ apps billed to this email.',
        url,
        'Only open this private link if you requested the discount. Otherwise ignore this email.',
      ].join('\n\n'),
    })
    return sent?.success === true
  }
  catch {
    // A mail outage must never turn a completed connection into a failed approval.
    return false
  }
}
