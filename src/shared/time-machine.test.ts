import { describe, expect, it } from 'vitest'
import { checkpointId, diffSummary, isValidCheckpointId, pruneCheckpoints, restoreFileList } from './time-machine'

describe('time machine', () => {
  it('creates id', () => {
    expect(checkpointId('My Edit', 123)).toBe('123-my-edit')
  })
  it('creates a safe id for empty and symbol-only labels', () => {
    expect(checkpointId('', 123)).toBe('123-checkpoint')
    expect(checkpointId('...', 123)).toBe('123-checkpoint')
    expect(checkpointId('a'.repeat(200), 123)).toBe(`123-${'a'.repeat(64)}`)
  })
  it('validates checkpoint ids strictly', () => {
    const up = '..'
    const pct = String.fromCharCode(37)
    const traversal = [up, up, 'etc', 'passwd'].join('/')
    const absolute = ['', 'etc', 'passwd'].join('/')
    const encoded = `${up}${pct}2f${up}${pct}2fetc`
    expect(isValidCheckpointId('123-my-edit')).toBe(true)
    expect(isValidCheckpointId('123-')).toBe(true)
    expect(isValidCheckpointId('')).toBe(false)
    expect(isValidCheckpointId(up)).toBe(false)
    expect(isValidCheckpointId(traversal)).toBe(false)
    expect(isValidCheckpointId(absolute)).toBe(false)
    expect(isValidCheckpointId(encoded)).toBe(false)
    expect(isValidCheckpointId('123-my_edit')).toBe(false)
    expect(isValidCheckpointId('123-a.b')).toBe(false)
    expect(isValidCheckpointId(`123-${'a'.repeat(200)}`)).toBe(false)
    expect(isValidCheckpointId('123-a/b')).toBe(false)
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
