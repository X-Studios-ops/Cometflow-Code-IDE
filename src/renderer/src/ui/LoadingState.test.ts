import { describe, expect, it } from 'vitest'
import { LOADING_COPY } from './LoadingState'

describe('LoadingState copy', () => {
  it('has one line of copy for each slow operation', () => {
    expect(Object.keys(LOADING_COPY).length).toBe(5)
    for (const key of Object.keys(LOADING_COPY)) {
      expect(LOADING_COPY[key as keyof typeof LOADING_COPY].length).toBeGreaterThan(0)
    }
  })

  it('copy ends with ellipsis for in-progress operations', () => {
    for (const value of Object.values(LOADING_COPY)) {
      expect(value.endsWith('…')).toBe(true)
    }
  })
})
