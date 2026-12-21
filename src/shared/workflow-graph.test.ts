import { describe, expect, it } from 'vitest'
import { hasCycle, resolveOrder } from './workflow-graph'

describe('workflow graph', () => {
  it('resolves order', () => {
    expect(resolveOrder([{ id: 'a' }, { id: 'b' }], [{ from: 'a', to: 'b' }])).toEqual(['a', 'b'])
  })
  it('rejects cycle', () => {
    expect(hasCycle([{ id: 'a' }, { id: 'b' }], [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }])).toBe(true)
  })
})