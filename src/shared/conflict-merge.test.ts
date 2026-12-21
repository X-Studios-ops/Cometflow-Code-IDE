import { describe, expect, it } from 'vitest'
import { resolveConflictFile, mergeHunk } from './conflict-merge'

describe('conflict merge', () => {
  it('resolves a hunk with ours', () => {
    const text = '<<<<<<< HEAD\nours line\n=======\ntheirs line\n>>>>>>> branch'
    expect(resolveConflictFile(text, ['ours'])).toBe('ours line')
  })
  it('resolves both', () => {
    expect(mergeHunk('a', 'b', 'both')).toBe('a\nb')
  })
})