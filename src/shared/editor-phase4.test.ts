import { describe, expect, it } from 'vitest'
import type { EditorTab } from './contracts'
import {
  closeOtherTabs,
  closeSavedTabs,
  closeTabsToRight,
  createEditorGroups,
  moveTabToGroup,
  pinTab,
  splitEditorGroup
} from './editor'

describe('phase 4 editor', () => {
  it('pins and reorders', () => {
    const state = { tabs: [{ path: 'a', content: '', savedContent: '', language: 'plaintext' as EditorTab['language'] }, { path: 'b', content: '', savedContent: '', language: 'plaintext' as EditorTab['language'] }], activePath: 'a' }
    const pinned = pinTab(state, 'b')
    expect(pinned.tabs[0]?.path).toBe('b')
  })

  it('closes others keeps pinned', () => {
    const state = { tabs: [{ path: 'a', content: '', savedContent: '', language: 'plaintext' as EditorTab['language'], pinned: true }, { path: 'b', content: '', savedContent: '', language: 'plaintext' as EditorTab['language'] }], activePath: 'b' }
    const result = closeOtherTabs(state, 'b')
    expect(result.tabs.map((tab) => tab.path)).toEqual(['a', 'b'])
  })

  it('closes to right', () => {
    const state = { tabs: [{ path: 'a', content: '', savedContent: '', language: 'plaintext' as EditorTab['language'] }, { path: 'b', content: '', savedContent: '', language: 'plaintext' as EditorTab['language'] }, { path: 'c', content: '', savedContent: '', language: 'plaintext' as EditorTab['language'] }], activePath: 'a' }
    const result = closeTabsToRight(state, 'a')
    expect(result.tabs.map((tab) => tab.path)).toEqual(['a'])
  })

  it('closes saved', () => {
    const state = { tabs: [{ path: 'a', content: 'x', savedContent: '', language: 'plaintext' as EditorTab['language'] }, { path: 'b', content: '', savedContent: '', language: 'plaintext' as EditorTab['language'] }], activePath: 'a' }
    const result = closeSavedTabs(state)
    expect(result.tabs.map((tab) => tab.path)).toEqual(['a'])
  })

  it('splits and moves tab', () => {
    const groups = createEditorGroups()
    const withTab = { ...groups, groups: [{ id: 'main', tabs: { tabs: [{ path: 'a', content: '', savedContent: '', language: 'plaintext' as EditorTab['language'] }], activePath: 'a' } }, { id: 'second', tabs: { tabs: [], activePath: null } }] }
    const moved = moveTabToGroup(withTab, 'a', 'second')
    expect(moved.groups.find((group) => group.id === 'second')?.tabs.tabs.map((tab) => tab.path)).toEqual(['a'])
  })

  it('split max two', () => {
    const groups = createEditorGroups()
    const split = splitEditorGroup(groups, 'main')
    const splitAgain = splitEditorGroup(split, 'main')
    expect(splitAgain.groups).toHaveLength(2)
  })
})