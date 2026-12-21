import { describe, expect, it } from 'vitest'
import { detectKeybindingConflicts } from './keybindings'

describe('keybindings', () => {
  it('detects conflicts', () => {
    expect(detectKeybindingConflicts([{ command: 'a', key: 'Mod+S' }, { command: 'b', key: 'mod+s' }])).toHaveLength(1)
  })
})