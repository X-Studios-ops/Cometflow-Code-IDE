import { describe, expect, it } from 'vitest'
import { checkpointId, diffSummary, pruneCheckpoints, restoreFileList } from './time-machine'

describe('time machine', () => {
  it('creates id', () => {
    expect(checkpointId('My Edit', 123)).toBe('123-my-edit')
  })
  it('prunes', () => {
    const checkpoints = [
      { id: '1', timestamp: 2, label: 'a', files: ['x'], sizeBytes: 10 },
      { id: '2', timestamp: 1, label: 'b', files: ['y'], sizeBytes: 10 }
    ]
    expect(pruneCheckpoints(checkpoints, 1, 100)).toHaveLength(1)
  })
  it('restores selected', () => {
    const checkpoint = { id: '1', timestamp: 1, label: 'a', files: ['x', 'y'], sizeBytes: 10 }
    expect(restoreFileList(checkpoint, ['x'])).toEqual(['x'])
  })
  it('diff summary', () => {
    const a = { id: '1', timestamp: 1, label: 'a', files: ['x'], sizeBytes: 10 }
    const b = { id: '2', timestamp: 2, label: 'b', files: ['x', 'y'], sizeBytes: 10 }
    expect(diffSummary(a, b)).toEqual({ added: 1, removed: 0, changed: 1 })
  })
})