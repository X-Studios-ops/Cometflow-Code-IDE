import { describe, expect, it } from 'vitest'
import {
  agentModeLabel,
  canTransitionAgentMode,
  detectRepeatedFailure,
  isDestructiveCommand,
  requiresApproval
} from './agent'

describe('agent phase 2 helpers', () => {
  it('labels modes', () => {
    expect(agentModeLabel('ask')).toBe('Ask')
    expect(agentModeLabel('review')).toBe('Review')
  })

  it('detects destructive commands', () => {
    expect(isDestructiveCommand('rm -rf dist')).toBe(true)
    expect(isDestructiveCommand('npm test')).toBe(false)
  })

  it('requires approval for destructive commands always', () => {
    expect(
      requiresApproval('destructive-command', {
        fileModification: false,
        terminalCommand: false,
        networkRequest: false,
        dependencyInstall: false,
        deploy: false,
        destructiveAlwaysAsk: false
      })
    ).toBe(true)
  })

  it('detects repeated failures', () => {
    expect(detectRepeatedFailure(['a', 'a'])).toBe(true)
    expect(detectRepeatedFailure(['a', 'b'])).toBe(false)
  })

  it('allows mode transitions', () => {
    expect(canTransitionAgentMode('plan', 'agent')).toBe(true)
  })
})