import { describe, expect, it } from 'vitest'
import { addTokens, canContinue, nextRole } from './multi-agent'

describe('multi-agent', () => {
  it('moves roles', () => {
    expect(nextRole('planner')).toBe('coder')
    expect(nextRole('docs')).toBeNull()
  })
  it('limits budget', () => {
    expect(canContinue({ usedTokens: 10, maxTokens: 10, steps: 0, maxSteps: 5 })).toBe(false)
  })
  it('adds tokens', () => {
    expect(addTokens({ usedTokens: 1, maxTokens: 10, steps: 0, maxSteps: 5 }, 2).usedTokens).toBe(3)
  })
})