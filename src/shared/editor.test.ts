import { describe, expect, it } from 'vitest'
import type { EditorTab, PreviewTarget } from './contracts'
import {
  activateTab,
  closeTab,
  closeTabsUnderPath,
  createEmptyEditorSession,
  createEmptyTabs,
  dirtyTabs,
  isTabDirty,
  markTabSaved,
  moveTab,
  openTab,
  renameTabsPath,
  sanitizeEditorSession,
  sanitizePreviewTarget,
  savePreviewTarget,
  clearPreviewTarget,
  restorePreviewTarget,
  isPreviewTargetMissing,
  setTabLanguage,
  updateTabContent,
  type EditorTabsState
} from './editor'

function open(state: EditorTabsState, path: string, content = ''): EditorTabsState {
  return openTab(state, { path, content, language: 'typescript' })
}

describe('tab state', () => {
  it('opens tabs and keeps the newest one active', () => {
    let state = createEmptyTabs()
    state = open(state, 'a.ts', 'a')
    state = open(state, 'b.ts', 'b')

    expect(state.tabs.map((tab) => tab.path)).toEqual(['a.ts', 'b.ts'])
    expect(state.activePath).toBe('b.ts')
  })

  it('activates an existing tab instead of opening a duplicate', () => {
    let state = open(createEmptyTabs(), 'a.ts', 'a')
    state = open(state, 'b.ts', 'b')
    state = open(state, 'a.ts', 'different text')

    expect(state.tabs).toHaveLength(2)
    expect(state.activePath).toBe('a.ts')
    expect(state.tabs[0]?.content).toBe('a')
  })

  it('does not activate a path that is not open', () => {
    const state = open(createEmptyTabs(), 'a.ts')
    expect(activateTab(state, 'missing.ts')).toBe(state)
    expect(activateTab(state, 'a.ts')).toBe(state)
  })
})

describe('dirty state', () => {
  it('starts clean and becomes dirty when the buffer changes', () => {
    let state = open(createEmptyTabs(), 'a.ts', 'const a = 1\n')
    expect(isTabDirty(state.tabs[0] as EditorTab)).toBe(false)

    state = updateTabContent(state, 'a.ts', 'const a = 2\n')
    expect(isTabDirty(state.tabs[0] as EditorTab)).toBe(true)
    expect(dirtyTabs(state).map((tab) => tab.path)).toEqual(['a.ts'])
  })

  it('becomes clean again when the text returns to the saved text', () => {
    let state = open(createEmptyTabs(), 'a.ts', 'hello')
    state = updateTabContent(state, 'a.ts', 'hello!')
    expect(isTabDirty(state.tabs[0] as EditorTab)).toBe(true)

    state = updateTabContent(state, 'a.ts', 'hello')
    expect(isTabDirty(state.tabs[0] as EditorTab)).toBe(false)
  })

  it('marks a tab saved with the text that was written', () => {
    let state = open(createEmptyTabs(), 'a.ts', 'one')
    state = updateTabContent(state, 'a.ts', 'two')
    state = markTabSaved(state, 'a.ts', 'two')
    expect(isTabDirty(state.tabs[0] as EditorTab)).toBe(false)
    expect(state.tabs[0]?.savedContent).toBe('two')

    // Typing while the save was running keeps the tab dirty.
    state = markTabSaved(updateTabContent(state, 'a.ts', 'two plus more'), 'a.ts', 'two')
    expect(isTabDirty(state.tabs[0] as EditorTab)).toBe(true)
    expect(state.tabs[0]?.content).toBe('two plus more')
  })

  it('reports every dirty tab in tab order', () => {
    let state = open(createEmptyTabs(), 'a.ts', 'a')
    state = open(state, 'b.ts', 'b')
    state = open(state, 'c.ts', 'c')
    state = updateTabContent(state, 'c.ts', 'changed')
    state = updateTabContent(state, 'a.ts', 'changed')

    expect(dirtyTabs(state).map((tab) => tab.path)).toEqual(['a.ts', 'c.ts'])
  })
})

describe('closing tabs', () => {
  function threeTabs(): EditorTabsState {
    let state = open(createEmptyTabs(), 'a.ts')
    state = open(state, 'b.ts')
    state = open(state, 'c.ts')
    return state
  }

  it('activates the next tab when the active tab closes', () => {
    let state = threeTabs()
    state = activateTab(state, 'b.ts')
    state = closeTab(state, 'b.ts')

    expect(state.tabs.map((tab) => tab.path)).toEqual(['a.ts', 'c.ts'])
    expect(state.activePath).toBe('c.ts')
  })

  it('activates the previous tab when the last tab closes', () => {
    const state = closeTab(threeTabs(), 'c.ts')
    expect(state.activePath).toBe('b.ts')
  })

  it('leaves the active tab alone when another tab closes', () => {
    let state = threeTabs()
    state = activateTab(state, 'c.ts')
    state = closeTab(state, 'a.ts')

    expect(state.activePath).toBe('c.ts')
    expect(state.tabs.map((tab) => tab.path)).toEqual(['b.ts', 'c.ts'])
  })

  it('clears the active tab when the final tab closes', () => {
    const state = closeTab(open(createEmptyTabs(), 'only.ts'), 'only.ts')
    expect(state).toEqual(createEmptyTabs())
  })

  it('ignores unknown paths', () => {
    const state = threeTabs()
    expect(closeTab(state, 'missing.ts')).toBe(state)
  })
})

describe('renames and deletes', () => {
  it('moves a renamed file tab and the active path', () => {
    let state = open(createEmptyTabs(), 'src/app.ts', 'x')
    state = open(state, 'README.md', 'y')
    state = renameTabsPath(state, 'src/app.ts', 'src/main.ts')

    expect(state.tabs.map((tab) => tab.path)).toEqual(['src/main.ts', 'README.md'])
    expect(state.activePath).toBe('README.md')

    state = activateTab(state, 'src/main.ts')
    state = renameTabsPath(state, 'src/main.ts', 'src/entry.ts')
    expect(state.activePath).toBe('src/entry.ts')
  })

  it('moves every tab inside a renamed folder', () => {
    let state = open(createEmptyTabs(), 'src/main/a.ts')
    state = open(state, 'src/main/nested/b.ts')
    state = open(state, 'docs/readme.md')
    state = renameTabsPath(state, 'src', 'app')

    expect(state.tabs.map((tab) => tab.path)).toEqual([
      'app/main/a.ts',
      'app/main/nested/b.ts',
      'docs/readme.md'
    ])
  })

  it('does not touch sibling paths with a shared prefix', () => {
    let state = open(createEmptyTabs(), 'src-extra/a.ts')
    state = open(state, 'src/a.ts')
    state = renameTabsPath(state, 'src', 'code')

    expect(state.tabs.map((tab) => tab.path)).toEqual(['src-extra/a.ts', 'code/a.ts'])
  })

  it('keeps the same state object when nothing matches the rename', () => {
    const state = open(createEmptyTabs(), 'a.ts')
    expect(renameTabsPath(state, 'b.ts', 'c.ts')).toBe(state)
  })

  it('closes tabs under a deleted file or folder', () => {
    let state = open(createEmptyTabs(), 'src/a.ts')
    state = open(state, 'src/nested/b.ts')
    state = open(state, 'README.md')
    state = activateTab(state, 'src/nested/b.ts')

    const afterFolder = closeTabsUnderPath(state, 'src')
    expect(afterFolder.tabs.map((tab) => tab.path)).toEqual(['README.md'])
    expect(afterFolder.activePath).toBe('README.md')

    const afterFile = closeTabsUnderPath(state, 'README.md')
    expect(afterFile.tabs.map((tab) => tab.path)).toEqual(['src/a.ts', 'src/nested/b.ts'])
    expect(afterFile.activePath).toBe('src/nested/b.ts')
  })

  it('updates the language after a rename that changes the extension', () => {
    let state = open(createEmptyTabs(), 'script.txt')
    state = setTabLanguage(state, 'script.txt', 'python')
    expect(state.tabs[0]?.language).toBe('python')
  })

  it('moves a tab to another position and clamps the index', () => {
    let state = open(createEmptyTabs(), 'a.ts')
    state = open(state, 'b.ts')
    state = open(state, 'c.ts')

    expect(moveTab(state, 'a.ts', 2).tabs.map((tab) => tab.path)).toEqual(['b.ts', 'c.ts', 'a.ts'])
    expect(moveTab(state, 'c.ts', 1).tabs.map((tab) => tab.path)).toEqual(['a.ts', 'c.ts', 'b.ts'])
    expect(moveTab(state, 'c.ts', 99)).toBe(state)
    expect(moveTab(state, 'a.ts', 0)).toBe(state)
    expect(moveTab(state, 'missing.ts', 1)).toBe(state)
  })
})

describe('editor session', () => {
  it('starts empty', () => {
    expect(createEmptyEditorSession()).toEqual({
      folderPath: null,
      openTabs: [],
      activeTab: null,
      previewTarget: null
    })
  })

  it('returns an empty session for invalid input', () => {
    expect(sanitizeEditorSession(null)).toEqual(createEmptyEditorSession())
    expect(sanitizeEditorSession('nope')).toEqual(createEmptyEditorSession())
    expect(sanitizeEditorSession([])).toEqual(createEmptyEditorSession())
  })

  it('normalizes and dedupes saved tabs', () => {
    const session = sanitizeEditorSession({
      folderPath: 'C:\\work\\app',
      openTabs: ['src\\a.ts', './src/b.ts', 'src/a.ts', '', 42, 'src/c.ts'],
      activeTab: 'src/b.ts'
    })

    expect(session.folderPath).toBe('C:\\work\\app')
    expect(session.openTabs).toEqual(['src/a.ts', 'src/b.ts', 'src/c.ts'])
    expect(session.activeTab).toBe('src/b.ts')
  })

  it('falls back to the first tab when the active tab is not open', () => {
    const session = sanitizeEditorSession({
      folderPath: null,
      openTabs: ['a.ts', 'b.ts'],
      activeTab: 'missing.ts'
    })

    expect(session.activeTab).toBe('a.ts')
    expect(session.folderPath).toBeNull()
  })

  it('returns a null active tab when no tabs are saved', () => {
    expect(sanitizeEditorSession({ folderPath: 'C:\\work', openTabs: [], activeTab: 'a.ts' })).toEqual(
      { folderPath: 'C:\\work', openTabs: [], activeTab: null, previewTarget: null }
    )
  })

  it('rejects a blank or non-string folder path', () => {
    expect(sanitizeEditorSession({ folderPath: '   ', openTabs: [] }).folderPath).toBeNull()
    expect(sanitizeEditorSession({ folderPath: 12, openTabs: [] }).folderPath).toBeNull()
  })

  it('caps the number of restored tabs', () => {
    const openTabs = Array.from({ length: 80 }, (_, index) => `file-${index}.ts`)
    const session = sanitizeEditorSession({ openTabs })
    expect(session.openTabs).toHaveLength(50)
  })
})

describe('preview target', () => {
  it('saves a preview target onto a session', () => {
    const session = createEmptyEditorSession()
    const next = savePreviewTarget(session, { url: 'http://localhost:5173/', external: false, command: 'npm run dev' })
    expect(next.previewTarget?.url).toBe('http://localhost:5173/')
    expect(next.previewTarget?.external).toBe(false)
    expect(next.previewTarget?.command).toBe('npm run dev')
  })

  it('restores a saved target', () => {
    const session = savePreviewTarget(createEmptyEditorSession(), { url: 'data:text/html,x', external: true })
    const restored = restorePreviewTarget(session)
    expect(restored?.url).toBe('data:text/html,x')
    expect(restored?.external).toBe(true)
  })

  it('clears the target on stop', () => {
    const session = savePreviewTarget(createEmptyEditorSession(), { url: 'http://localhost:5173/', external: false })
    const cleared = clearPreviewTarget(session)
    expect(cleared.previewTarget).toBeNull()
  })

  it('clears when a path target is missing on disk', () => {
    const target = sanitizePreviewTarget({ url: '/tmp/missing.html', external: false })
    expect(isPreviewTargetMissing(target, false)).toBe(true)
    expect(isPreviewTargetMissing(target, true)).toBe(false)
  })

  it('ignores corrupt or older-version values', () => {
    expect(sanitizePreviewTarget(null)).toBeNull()
    expect(sanitizePreviewTarget('old')).toBeNull()
    expect(sanitizePreviewTarget({})).toBeNull()
    expect(sanitizePreviewTarget({ version: 1 })).toBeNull()
    const session = sanitizeEditorSession({ folderPath: 'C:\\work', openTabs: [], previewTarget: 'garbage' } as unknown)
    expect(session.previewTarget).toBeNull()
  })

  it('external targets are not considered missing', () => {
    const target = sanitizePreviewTarget({ url: 'https://example.com', external: true })
    expect(isPreviewTargetMissing(target, false)).toBe(false)
  })
})
