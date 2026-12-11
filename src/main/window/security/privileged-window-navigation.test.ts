import { describe, expect, it } from 'vitest'
import { normalizePrivilegedExternalUrl } from './privileged-window-navigation'

describe('normalizePrivilegedExternalUrl', () => {
  it('allows exact Conidia support mailto and safe http(s) URLs', () => {
    expect(normalizePrivilegedExternalUrl('mailto:iatechsoftware@gmail.com')).toBe(
      'mailto:iatechsoftware@gmail.com'
    )
    expect(normalizePrivilegedExternalUrl('  MAILTO:iatechsoftware@gmail.com  ')).toBe(
      'MAILTO:iatechsoftware@gmail.com'
    )
    expect(normalizePrivilegedExternalUrl('https://conidia.invalid')).toBe(
      'https://conidia.invalid/'
    )
  })

  it('rejects arbitrary mailto recipients, query headers, and non-http schemes', () => {
    expect(
      normalizePrivilegedExternalUrl(
        'mailto:iatechsoftware@gmail.com?body=hello&attach=/etc/passwd'
      )
    ).toBeNull()
    expect(
      normalizePrivilegedExternalUrl('mailto:iatechsoftware@gmail.com?bcc=attacker@example.com')
    ).toBeNull()
    expect(normalizePrivilegedExternalUrl('mailto:someone-else@example.com')).toBeNull()
    expect(
      normalizePrivilegedExternalUrl('mailto:iatechsoftware@gmail.com%0Abcc:attacker@example.com')
    ).toBeNull()
    expect(normalizePrivilegedExternalUrl('javascript:alert(1)')).toBeNull()
    expect(normalizePrivilegedExternalUrl('file:///etc/passwd')).toBeNull()
  })
})
