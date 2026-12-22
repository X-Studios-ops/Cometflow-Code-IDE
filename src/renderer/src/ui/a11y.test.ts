import { describe, expect, it } from 'vitest'
import { iconButtonLabel, isFocusable, motionDuration, nextFocusIndex } from './a11y'

describe('a11y helpers', () => {
  it('isFocusable respects disabled and hidden', () => {
    expect(isFocusable({ disabled: true })).toBe(false)
    expect(isFocusable({ hidden: true })).toBe(false)
    expect(isFocusable({ tabIndex: -1 })).toBe(false)
    expect(isFocusable({ tabIndex: 0 })).toBe(true)
    expect(isFocusable(null)).toBe(false)
  })

  it('iconButtonLabel capitalizes the action', () => {
    expect(iconButtonLabel('close')).toBe('Close')
    expect(iconButtonLabel('  save file  ')).toBe('Save file')
    expect(iconButtonLabel('')).toBe('')
  })

  it('nextFocusIndex wraps around', () => {
    expect(nextFocusIndex(0, 3, 1)).toBe(1)
    expect(nextFocusIndex(2, 3, 1)).toBe(0)
    expect(nextFocusIndex(0, 3, -1)).toBe(2)
  })

  it('motionDuration returns 0 when reduced', () => {
    expect(motionDuration(200, true)).toBe(0)
    expect(motionDuration(200, false)).toBe(200)
  })
})
