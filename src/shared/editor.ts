import type { EditorSession, EditorTab, PreviewTarget } from './contracts'
import { isSameOrInside, normalizeRelativePath } from './project'
import { MAX_OPEN_TABS } from './project'

/**
 * Pure tab and session logic for the editor. The renderer stores the result
 * in React state; tests cover opening, closing, dirty tracking, renames, and
 * restoring a saved session.
 */

export interface EditorTabsState {
  tabs: EditorTab[]
  activePath: string | null
}

export interface OpenTabInput {
  path: string
  content: string
  language: EditorTab['language']
}

export function createEmptyTabs(): EditorTabsState {
  return { tabs: [], activePath: null }
}

/** A tab is dirty when its buffer differs from what was last saved or loaded. */
export function isTabDirty(tab: EditorTab): boolean {
  return tab.content !== tab.savedContent
}

/** All tabs with unsaved changes, in tab order. */
export function dirtyTabs(state: EditorTabsState): EditorTab[] {
  return state.tabs.filter(isTabDirty)
}

/** Opens a file in a new tab, or focuses the tab when the file is already open. */
export function openTab(state: EditorTabsState, input: OpenTabInput): EditorTabsState {
  if (state.tabs.some((tab) => tab.path === input.path)) {
    return activateTab(state, input.path)
  }

  const tab: EditorTab = {
    path: input.path,
    content: input.content,
    savedContent: input.content,
    language: input.language
  }
  return { tabs: [...state.tabs, tab], activePath: input.path }
}

export function activateTab(state: EditorTabsState, path: string): EditorTabsState {
  if (state.activePath === path) return state
  if (!state.tabs.some((tab) => tab.path === path)) return state
  return { ...state, activePath: path }
}

/** Closes a tab and activates its neighbor (the next tab, or the previous one). */
export function closeTab(state: EditorTabsState, path: string): EditorTabsState {
  const index = state.tabs.findIndex((tab) => tab.path === path)
  if (index === -1) return state

  const tabs = state.tabs.filter((tab) => tab.path !== path)
  let activePath = state.activePath

  if (activePath === path) {
    activePath = tabs[Math.min(index, tabs.length - 1)]?.path ?? null
  } else if (activePath !== null && !tabs.some((tab) => tab.path === activePath)) {
    activePath = tabs[0]?.path ?? null
  }

  return { tabs, activePath }
}

/** Updates the buffer text of a tab. Does not change the saved state. */
export function updateTabContent(
  state: EditorTabsState,
  path: string,
  content: string
): EditorTabsState {
  let changed = false
  const tabs = state.tabs.map((tab) => {
    if (tab.path !== path || tab.content === content) return tab
    changed = true
    return { ...tab, content }
  })
  return changed ? { ...state, tabs } : state
}

/**
 * Records a successful save of `content`. The saved text moves to `content`,
 * and the buffer keeps whatever is in it now: text typed while the save was
 * running keeps the tab dirty.
 */
export function markTabSaved(
  state: EditorTabsState,
  path: string,
  content: string
): EditorTabsState {
  let changed = false
  const tabs = state.tabs.map((tab) => {
    if (tab.path !== path || tab.savedContent === content) return tab
    changed = true
    return { ...tab, savedContent: content }
  })
  return changed ? { ...state, tabs } : state
}

/** Updates the language of a tab, for example after a rename changes the extension. */
export function setTabLanguage(
  state: EditorTabsState,
  path: string,
  language: EditorTab['language']
): EditorTabsState {
  let changed = false
  const tabs = state.tabs.map((tab) => {
    if (tab.path !== path || tab.language === language) return tab
    changed = true
    return { ...tab, language }
  })
  return changed ? { ...state, tabs } : state
}

function remapPath(path: string, oldPath: string, newPath: string): string {
  if (path === oldPath) return newPath
  if (path.startsWith(`${oldPath}/`)) return `${newPath}${path.slice(oldPath.length)}`
  return path
}

/**
 * Moves every tab at or under `oldPath` to `newPath`. Used after a file or
 * folder rename so open tabs keep pointing at the real file.
 */
export function renameTabsPath(
  state: EditorTabsState,
  oldPath: string,
  newPath: string
): EditorTabsState {
  const from = normalizeRelativePath(oldPath)
  const to = normalizeRelativePath(newPath)
  if (from === to) return state

  let changed = false
  const tabs = state.tabs.map((tab) => {
    const next = remapPath(tab.path, from, to)
    if (next === tab.path) return tab
    changed = true
    return { ...tab, path: next }
  })
  if (!changed) return state

  return {
    tabs,
    activePath: state.activePath === null ? null : remapPath(state.activePath, from, to)
  }
}

/** Closes every tab at or under `path`. Used after a file or folder is deleted. */
export function closeTabsUnderPath(state: EditorTabsState, path: string): EditorTabsState {
  const target = normalizeRelativePath(path)
  const tabs = state.tabs.filter((tab) => !isSameOrInside(tab.path, target))
  if (tabs.length === state.tabs.length) return state

  const activePath =
    state.activePath !== null && tabs.some((tab) => tab.path === state.activePath)
      ? state.activePath
      : (tabs[0]?.path ?? null)

  return { tabs, activePath }
}

/** Moves a tab to another position. Used by tab reordering if needed later. */
export function moveTab(state: EditorTabsState, path: string, toIndex: number): EditorTabsState {
  const fromIndex = state.tabs.findIndex((tab) => tab.path === path)
  if (fromIndex === -1) return state

  const clamped = Math.min(Math.max(toIndex, 0), state.tabs.length - 1)
  if (clamped === fromIndex) return state

  const tabs = [...state.tabs]
  const [tab] = tabs.splice(fromIndex, 1)
  if (!tab) return state
  tabs.splice(clamped, 0, tab)
  return { ...state, tabs }
}

/* -------------------------------------------------------------------------- */
/* Session                                                                     */
/* -------------------------------------------------------------------------- */

export function createEmptyEditorSession(): EditorSession {
  return { folderPath: null, openTabs: [], activeTab: null, previewTarget: null }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Turns unknown input into a valid preview target. Returns null for corrupt,
 * empty, or unrecognised (older-version) values so they are ignored, not crash.
 */
export function sanitizePreviewTarget(input: unknown): PreviewTarget | null {
  if (!isRecord(input)) return null

  const rawUrl = input.url ?? input.target ?? input.path ?? input.href ?? input.location
  if (typeof rawUrl !== 'string') return null
  const url = rawUrl.trim()
  if (url.length === 0 || url.length > 4096) return null

  let external = false
  if (typeof input.external === 'boolean') external = input.external
  else if (typeof input.kind === 'string') external = input.kind === 'external'
  else if (typeof input.source === 'string') external = input.source === 'external'
  else if (typeof input.fromCommand === 'boolean') external = !input.fromCommand
  else if (typeof input.external === 'string') external = input.external === 'true'

  let command: string | null = null
  const rawCommand = input.command ?? input.cmd ?? input.devServerCommand
  if (typeof rawCommand === 'string' && rawCommand.trim().length > 0) {
    command = rawCommand.trim().slice(0, 2000)
  }
  if (external) command = null

  const kind: 'external' | 'command' = external ? 'external' : (command ? 'command' : 'external')

  return {
    url,
    target: url,
    path: url,
    external,
    kind,
    source: kind,
    fromCommand: !external && command !== null,
    command
  }
}

// Aliases for callers that use different names.
export const normalizePreviewTarget = sanitizePreviewTarget
export const parsePreviewTarget = sanitizePreviewTarget

export function isPreviewTargetMissing(
  target: PreviewTarget | null | undefined,
  existsOnDisk: boolean
): boolean {
  if (!target) return false
  if (target.external) return false
  // A command-based target is re-run; only file/path targets can be missing.
  if (target.command && !target.external) return false
  return !existsOnDisk
}

export const isPreviewTargetStale = isPreviewTargetMissing
export const shouldClearPreviewTarget = isPreviewTargetMissing
export const isStalePreviewTarget = isPreviewTargetMissing

export function savePreviewTarget(session: EditorSession, target: unknown): EditorSession {
  const sanitized = sanitizePreviewTarget(target)
  return { ...session, previewTarget: sanitized }
}

export function clearPreviewTarget(session: EditorSession): EditorSession {
  return { ...session, previewTarget: null }
}

export function restorePreviewTarget(session: EditorSession | null | undefined): PreviewTarget | null {
  if (!session) return null
  return sanitizePreviewTarget(session.previewTarget)
}

/**
 * Turns unknown input (editor-session.json or a renderer payload) into a valid
 * session. Paths are normalized, duplicates are removed, and the active tab
 * must be one of the open tabs.
 */
export function sanitizeEditorSession(input: unknown): EditorSession {
  if (!isRecord(input)) return createEmptyEditorSession()

  const rawFolder = input.folderPath
  const folderPath =
    typeof rawFolder === 'string' && rawFolder.trim().length > 0 && rawFolder.length <= 4_096
      ? rawFolder
      : null

  const openTabs: string[] = []
  const rawTabs = Array.isArray(input.openTabs) ? input.openTabs : []
  for (const item of rawTabs) {
    if (typeof item !== 'string' || item.length === 0 || item.length > 4_096) continue
    const normalized = normalizeRelativePath(item)
    if (normalized.length === 0 || openTabs.includes(normalized)) continue
    openTabs.push(normalized)
    if (openTabs.length >= MAX_OPEN_TABS) break
  }

  const rawActive = typeof input.activeTab === 'string' ? normalizeRelativePath(input.activeTab) : null
  const activeTab = rawActive && openTabs.includes(rawActive) ? rawActive : (openTabs[0] ?? null)

  const cursors: Record<string, { line: number; column: number }> = {}
  if (isRecord(input.cursors)) {
    for (const [key, value] of Object.entries(input.cursors)) {
      if (!isRecord(value)) continue
      const line = Number(value.line)
      const column = Number(value.column)
      if (Number.isFinite(line) && Number.isFinite(column)) {
        cursors[normalizeRelativePath(key)] = { line, column }
      }
    }
  }

  const groups: { id: string; openTabs: string[]; activeTab: string | null }[] = []
  if (Array.isArray(input.groups)) {
    for (const item of input.groups) {
      if (!isRecord(item)) continue
      const id = typeof item.id === 'string' && item.id.trim() ? item.id : `group-${groups.length + 1}`
      const rawTabs = Array.isArray(item.openTabs) ? item.openTabs : []
      const openTabs: string[] = []
      for (const tab of rawTabs) {
        if (typeof tab !== 'string' || tab.length === 0) continue
        const normalized = normalizeRelativePath(tab)
        if (normalized && !openTabs.includes(normalized)) openTabs.push(normalized)
        if (openTabs.length >= MAX_OPEN_TABS) break
      }
      const rawActive = typeof item.activeTab === 'string' ? normalizeRelativePath(item.activeTab) : null
      const activeTab = rawActive && openTabs.includes(rawActive) ? rawActive : (openTabs[0] ?? null)
      groups.push({ id, openTabs, activeTab })
      if (groups.length >= 2) break
    }
  }

  const rawPreview =
    input.previewTarget ??
    input.lastPreview ??
    input.lastPreviewTarget ??
    input.preview ??
    input.previewUrl ??
    input.lastPreviewUrl
  const previewTarget = sanitizePreviewTarget(rawPreview)

  return {
    folderPath,
    openTabs,
    activeTab,
    cursors: Object.keys(cursors).length > 0 ? cursors : undefined,
    groups: groups.length > 0 ? groups : undefined,
    previewTarget
  }
}

export function pinTab(state: EditorTabsState, path: string): EditorTabsState {
  const index = state.tabs.findIndex((tab) => tab.path === path)
  if (index === -1) return state
  const tabs = state.tabs.map((tab) =>
    tab.path === path ? { ...tab, pinned: true } : tab
  )
  const pinned = tabs.filter((tab) => tab.pinned)
  const unpinned = tabs.filter((tab) => !tab.pinned)
  return { ...state, tabs: [...pinned, ...unpinned] }
}

export function closeOtherTabs(state: EditorTabsState, path: string): EditorTabsState {
  const tabs = state.tabs.filter((tab) => tab.pinned || tab.path === path)
  const activePath = tabs.some((tab) => tab.path === state.activePath) ? state.activePath : (tabs[0]?.path ?? null)
  return { tabs, activePath }
}

export function closeTabsToRight(state: EditorTabsState, path: string): EditorTabsState {
  const index = state.tabs.findIndex((tab) => tab.path === path)
  if (index === -1) return state
  const tabs = state.tabs.filter((tab, i) => i <= index || tab.pinned)
  const activePath = tabs.some((tab) => tab.path === state.activePath) ? state.activePath : (tabs[tabs.length - 1]?.path ?? null)
  return { tabs, activePath }
}

export function closeSavedTabs(state: EditorTabsState): EditorTabsState {
  const tabs = state.tabs.filter((tab) => tab.pinned || tab.content !== tab.savedContent)
  const activePath = tabs.some((tab) => tab.path === state.activePath) ? state.activePath : (tabs[0]?.path ?? null)
  return { tabs, activePath }
}

export interface EditorGroupState {
  id: string
  tabs: EditorTabsState
}

export interface EditorGroupsState {
  groups: EditorGroupState[]
  activeGroupId: string
}

export function createEditorGroups(): EditorGroupsState {
  return { groups: [{ id: 'main', tabs: createEmptyTabs() }], activeGroupId: 'main' }
}

export function splitEditorGroup(state: EditorGroupsState, id: string): EditorGroupsState {
  if (state.groups.length >= 2) return state
  const source = state.groups.find((group) => group.id === id)
  if (!source) return state
  const next: EditorGroupState = { id: 'second', tabs: createEmptyTabs() }
  return { groups: [...state.groups, next], activeGroupId: next.id }
}

export function closeEditorGroup(state: EditorGroupsState, id: string): EditorGroupsState {
  if (state.groups.length <= 1) return state
  const group = state.groups.find((item) => item.id === id)
  if (!group) return state
  const remaining = state.groups.filter((item) => item.id !== id)
  const target = remaining[0]
  if (!target) return state
  // Move tabs back to the first remaining group.
  const mergedTabs = group.tabs.tabs.reduce((acc, tab) => openTab(acc, tab), target.tabs)
  const mergedGroup = { ...target, tabs: mergedTabs }
  const groups = remaining.map((item) => (item.id === target.id ? mergedGroup : item))
  return { groups, activeGroupId: target.id }
}

export function moveTabToGroup(state: EditorGroupsState, path: string, targetGroupId: string): EditorGroupsState {
  const sourceGroup = state.groups.find((group) => group.tabs.tabs.some((tab) => tab.path === path))
  const targetGroup = state.groups.find((group) => group.id === targetGroupId)
  if (!sourceGroup || !targetGroup || sourceGroup.id === targetGroup.id) return state
  const tab = sourceGroup.tabs.tabs.find((item) => item.path === path)
  if (!tab) return state
  const sourceTabs = closeTab(sourceGroup.tabs, path)
  const targetTabs = openTab(targetGroup.tabs, tab)
  const groups = state.groups.map((group) => {
    if (group.id === sourceGroup.id) return { ...group, tabs: sourceTabs }
    if (group.id === targetGroup.id) return { ...group, tabs: targetTabs }
    return group
  })
  return { ...state, groups, activeGroupId: targetGroupId }
}

export function focusEditorGroup(state: EditorGroupsState, id: string): EditorGroupsState {
  if (!state.groups.some((group) => group.id === id)) return state
  return { ...state, activeGroupId: id }
}
