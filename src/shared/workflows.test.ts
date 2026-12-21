import { describe, expect, it } from 'vitest'
import { orderedSteps, shouldStopAfterFailure, validateWorkflow } from './workflows'

describe('workflows', () => {
  it('validates', () => {
    expect(validateWorkflow({ name: '', steps: [] })).not.toBeNull()
  })
  it('orders', () => {
    const workflow = { name: 'x', steps: [{ id: 'a', kind: 'shell' as const, command: 'echo' }] }
    expect(orderedSteps(workflow)).toHaveLength(1)
  })
  it('stops on failure', () => {
    expect(shouldStopAfterFailure({ id: 'a', kind: 'shell', command: 'x' }, true)).toBe(true)
  })
})