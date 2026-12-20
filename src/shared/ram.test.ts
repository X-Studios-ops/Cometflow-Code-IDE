import { describe, expect, it } from 'vitest'
import { LIGHT_RAM_BYTES, MEDIUM_RAM_BYTES, formatRam, ramTier } from './ram'

describe('ramTier', () => {
  it('returns light below 8 GB', () => {
    expect(ramTier(4 * 1024 * 1024 * 1024)).toBe('light')
    expect(ramTier(LIGHT_RAM_BYTES - 1)).toBe('light')
  })
  it('returns medium between 8 and 16 GB', () => {
    expect(ramTier(LIGHT_RAM_BYTES)).toBe('medium')
    expect(ramTier(MEDIUM_RAM_BYTES - 1)).toBe('medium')
  })
  it('returns heavy at 16 GB and above', () => {
    expect(ramTier(MEDIUM_RAM_BYTES)).toBe('heavy')
    expect(ramTier(32 * 1024 * 1024 * 1024)).toBe('heavy')
  })
  it('handles non-finite input as light', () => {
    expect(ramTier(Number.NaN)).toBe('light')
  })
})

describe('formatRam', () => {
  it('formats bytes as GB', () => {
    expect(formatRam(16 * 1024 * 1024 * 1024)).toBe('16.0 GB')
  })
  it('returns Unknown for bad input', () => {
    expect(formatRam(0)).toBe('Unknown')
  })
})
