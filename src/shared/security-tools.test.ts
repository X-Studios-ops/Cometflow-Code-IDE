import { describe, expect, it } from 'vitest'
import { contrastRatio, detectApiKeyLeaks, normalizeActivityBarOrder, parseAuditSummary, scanSecrets, validateBackupName, validateTheme } from './security-tools'

describe('security tools', () => {
  it('scans secrets', () => {
    expect(scanSecrets('token = ghp_abcdefghijklmnopqrstuvwxyz1234567890').length).toBeGreaterThan(0)
  })
  it('detects api key leaks', () => {
    expect(detectApiKeyLeaks('abc', ['abc'])).toBe(1)
  })
  it('parses audit', () => {
    expect(parseAuditSummary('2 critical\n5 high')).toEqual({ critical: 2, high: 5, moderate: 0, low: 0 })
  })
  it('validates theme', () => {
    expect(validateTheme({ foreground: '#000000', background: '#ffffff', accent: '#0000ff' })).toBeNull()
  })
  it('normalizes activity bar', () => {
    expect(normalizeActivityBarOrder(['a', 'a', 'b'])).toEqual(['a', 'b'])
  })
  it('validates backup name', () => {
    expect(validateBackupName('backup.zip')).toBe(true)
  })
  it('contrast', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeGreaterThan(4.5)
  })
})