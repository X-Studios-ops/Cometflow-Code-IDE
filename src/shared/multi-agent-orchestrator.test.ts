import { describe, expect, it } from 'vitest'
import { runOrchestrator } from './multi-agent-orchestrator'

describe('orchestrator', () => {
  it('runs roles', async () => {
    const result = await runOrchestrator('task', { call: async (role) => ({ text: role, tokens: 1 }) }, { usedTokens: 0, maxTokens: 10, steps: 0, maxSteps: 10 }, () => true)
    expect(result.timeline).toHaveLength(5)
  })
  it('stops on failed call', async () => {
    const result = await runOrchestrator('task', { call: async () => { throw new Error('boom') } }, { usedTokens: 0, maxTokens: 10, steps: 0, maxSteps: 10 }, () => true)
    expect(result.stoppedReason).toContain('boom')
  })
  it('stops on budget', async () => {
    const result = await runOrchestrator('task', { call: async (role) => ({ text: role, tokens: 10 }) }, { usedTokens: 9, maxTokens: 10, steps: 0, maxSteps: 10 }, () => true)
    expect(result.stoppedReason).toContain('budget')
  })
  it('requires approval', async () => {
    const result = await runOrchestrator('task', { call: async (role) => ({ text: role, tokens: 1 }) }, { usedTokens: 0, maxTokens: 10, steps: 0, maxSteps: 10 }, () => false)
    expect(result.stoppedReason).toContain('approval')
  })
})