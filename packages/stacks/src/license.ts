export const LICENSE_PREFIX = 'rhq_lic_'
const LICENSE_PATTERN = new RegExp(`^${LICENSE_PREFIX}[0-9a-f]{32}$`, 'i')

export class License {
  private readonly key: string | null

  constructor(key?: string | null) {
    const trimmed = typeof key === 'string' ? key.trim() : ''
    this.key = trimmed.length > 0 ? trimmed : null
  }

  present(): boolean {
    return this.key !== null
  }

  valid(): boolean {
    return this.key !== null && LICENSE_PATTERN.test(this.key)
  }

  notice(): string | null {
    if (this.valid())
      return null

    if (!this.present())
      return 'Unlicensed. Reports work in full; set REPORTSHQ_LICENSE to remove this notice.'

    return 'That licence key is not in the expected format. Reports are unaffected.'
  }
}
