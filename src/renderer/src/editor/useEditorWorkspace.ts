import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  EditorSession,
  EditorTab,
  OpenedProject,
  ProjectEntry,
  ProjectEntryKind
} from '@shared/contracts'
import {
  activateTab,
  closeOtherTabs,
  closeSavedTabs,
  closeTab as closeTabState,
  closeTabsToRight,
  closeTabsUnderPath,
  createEmptyTabs,
  pinTab,
  isTabDirty,
  markTabSaved,
  openTab,
  renameTabsPath,
  setTabLanguage,
  updateTabContent,
  type EditorTabsState
} from '@shared/editor'
import { userMessageFromError } from '@shared/errors'
import {
  baseName,
  isIgnoredFolderName,
  isSameOrInside,
  languageForFile,
  normalizeRelativePath,
  parentDirectory
} from '@shared/project'

const SESSION_SAVE_DEBOUNCE_MS = 350

export interface EditorNotice {
  id: number
  title: string
  detail: string
}

export interface EditorSelection {
  path: string
  kind: ProjectEntryKind
}

export interface EditorWorkspaceController {
  ready: boolean
  folder: OpenedProject | null
  tabsState: EditorTabsState
  tabs: EditorTab[]
  activeTab: EditorTab | null
  notice: EditorNotice | null
  tree: Record<string, ProjectEntry[]>
  expanded: ReadonlySet<string>
  loadingDirs: ReadonlySet<string>
  selection: EditorSelection | null
  select: (selection: EditorSelection | null) => void
  toggleDir: (relativePath: string) => void
  revealPath: (relativePath: string) => Promise<void>
  refreshTree: () => Promise<void>
  collapseAll: () => void
  dismissNotice: () => void
  showNotice: (title: string, detail: string) => void
  openFolderDialog: () => Promise<boolean>
  /** Opens a known folder path, for example the folder a clone created. */
  openFolderPath: (path: string) => Promise<boolean>
  closeFolder: () => Promise<void>
  openFile: (relativePath: string) => Promise<void>
  /** Reloads an open, clean tab from disk after the file changed outside the editor. */
  reloadFile: (relativePath: string) => Promise<void>
  createFile: (parentDirectory: string, name: string) => Promise<string | null>
  createFolder: (parentDirectory: string, name: string) => Promise<string | null>
  renameEntry: (relativePath: string, newName: string) => Promise<string | null>
  deleteEntry: (relativePath: string) => Promise<boolean>
  activate: (relativePath: string) => void
  updateContent: (relativePath: string, content: string) => void
  saveTab: (relativePath?: string) => Promise<boolean>
  saveAll: () => Promise<void>
  closeTab: (relativePath: string) => void
  closeAllTabs: () => void
  closeOtherTabs: (relativePath: string) => void
  closeTabsToRight: (relativePath: string) => void
  closeSavedTabs: () => void
  pinTab: (relativePath: string) => void
  searchFiles: () => Promise<string[]>
}

interface UseEditorWorkspaceOptions {
  showIgnoredFolders: boolean
  formatOnSave: boolean
  onError: (message: string) => void
}

/**
 * Owns the editor workspace: the open folder, the lazily loaded file tree,
 * the tabs with their buffers, and the saved session. It lives above the
 * editor view so switching to Chat and back never loses open tabs.
 */
export function useEditorWorkspace({
  showIgnoredFolders,
  formatOnSave,
  onError
}: UseEditorWorkspaceOptions): EditorWorkspaceController {
  const [ready, setReady] = useState(false)
  const [folder, setFolder] = useState<OpenedProject | null>(null)
  const [tabsState, setTabsState] = useState<EditorTabsState>(createEmptyTabs)
  const [notice, setNotice] = useState<EditorNotice | null>(null)
  const [tree, setTree] = useState<Record<string, ProjectEntry[]>>({})
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set<string>())
  const [loadingDirs, setLoadingDirs] = useState<ReadonlySet<string>>(new Set<string>())
  const [selection, setSelection] = useState<EditorSelection | null>(null)

  const folderRef = useRef<OpenedProject | null>(null)
  const folderTokenRef = useRef(0)
  const tabsRef = useRef(tabsState)
  const expandedRef = useRef(expanded)
  const noticeIdRef = useRef(0)

  useEffect(() => {
    tabsRef.current = tabsState
  }, [tabsState])

  useEffect(() => {
    expandedRef.current = expanded
  }, [expanded])

  const showNotice = useCallback((title: string, detail: string) => {
    noticeIdRef.current += 1
    setNotice({ id: noticeIdRef.current, title, detail })
  }, [])

  const dismissNotice = useCallback(() => setNotice(null), [])

  /* ------------------------------------------------------------------------ */
  /* Tree                                                                     */
  /* ------------------------------------------------------------------------ */

  const setLoading = useCallback((dir: string, loading: boolean) => {
    setLoadingDirs((previous) => {
      const next = new Set(previous)
      if (loading) next.add(dir)
      else next.delete(dir)
      return next
    })
  }, [])

  const loadDirectory = useCallback(
    async (dir: string): Promise<boolean> => {
      const token = folderTokenRef.current
      setLoading(dir, true)
      try {
        const entries = await window.cometflow.project.list(dir, showIgnoredFolders)
        if (token !== folderTokenRef.current) return false
        setTree((previous) => ({ ...previous, [dir]: entries }))
        return true
      } catch (caught) {
        if (token === folderTokenRef.current) onError(userMessageFromError(caught))
        return false
      } finally {
        if (token === folderTokenRef.current) setLoading(dir, false)
      }
    },
    [showIgnoredFolders, onError, setLoading]
  )

  const refreshTree = useCallback(
    async (dirsOverride?: string[]): Promise<void> => {
      if (!folderRef.current) return
      const token = folderTokenRef.current
      const dirs = dirsOverride ?? ['', ...Array.from(expandedRef.current)]

      const results = await Promise.all(
        dirs.map(async (dir) => {
          try {
            const entries = await window.cometflow.project.list(dir, showIgnoredFolders)
            return { dir, entries }
          } catch {
            return { dir, entries: null }
          }
        })
      )
      if (token !== folderTokenRef.current) return

      const next: Record<string, ProjectEntry[]> = {}
      const failed: string[] = []
      for (const result of results) {
        if (result.entries) next[result.dir] = result.entries
        else if (result.dir !== '') failed.push(result.dir)
      }
      setTree(next)
      if (failed.length > 0) {
        setExpanded((previous) => {
          const updated = new Set(previous)
          for (const dir of failed) updated.delete(dir)
          return updated
        })
      }
    },
    [showIgnoredFolders]
  )

  const toggleDir = useCallback(
    (relativePath: string) => {
      const dir = normalizeRelativePath(relativePath)
      if (expandedRef.current.has(dir)) {
        setExpanded((previous) => {
          const next = new Set(previous)
          next.delete(dir)
          return next
        })
      } else {
        setExpanded((previous) => new Set(previous).add(dir))
        void loadDirectory(dir)
      }
    },
    [loadDirectory]
  )

  const revealPath = useCallback(
    async (relativePath: string): Promise<void> => {
      if (!folderRef.current) return
      const parts = normalizeRelativePath(relativePath).split('/')
      parts.pop()
      if (parts.length === 0) return

      const dirs: string[] = []
      let current = ''
      for (const part of parts) {
        current = current === '' ? part : `${current}/${part}`
        dirs.push(current)
      }

      setExpanded((previous) => {
        const next = new Set(previous)
        for (const dir of dirs) next.add(dir)
        return next
      })

      const token = folderTokenRef.current
      for (const dir of dirs) {
        try {
          const entries = await window.cometflow.project.list(dir, showIgnoredFolders)
          if (token !== folderTokenRef.current) return
          setTree((previous) => ({ ...previous, [dir]: entries }))
        } catch {
          return
        }
      }
    },
    [showIgnoredFolders]
  )

  const collapseAll = useCallback(() => {
    setExpanded(new Set<string>())
  }, [])

  /* ------------------------------------------------------------------------ */
  /* Folder session                                                           */
  /* ------------------------------------------------------------------------ */

  const adoptFolder = useCallback(
    async (
      project: OpenedProject,
      restoreTabs: string[],
      restoreActive: string | null
    ): Promise<void> => {
      folderRef.current = project
      folderTokenRef.current += 1
      const token = folderTokenRef.current

      setFolder(project)
      setTree({})
      setExpanded(new Set<string>())
      setSelection(null)
      setNotice(null)
      setTabsState(createEmptyTabs())

      try {
        const entries = await window.cometflow.project.list('', showIgnoredFolders)
        if (token === folderTokenRef.current) setTree({ '': entries })
      } catch (caught) {
        if (token === folderTokenRef.current) onError(userMessageFromError(caught))
      }

      if (restoreTabs.length === 0) return

      const restored: EditorTab[] = []
      for (const raw of restoreTabs) {
        const relativePath = normalizeRelativePath(raw)
        if (relativePath.length === 0) continue
        try {
          const file = await window.cometflow.project.readFile(relativePath)
          const path = normalizeRelativePath(file.path)
          restored.push({
            path,
            content: file.content,
            savedContent: file.content,
            language: languageForFile(path)
          })
        } catch {
          // A tab that can no longer be opened is skipped on restore.
        }
        if (token !== folderTokenRef.current) return
      }

      let next = createEmptyTabs()
      for (const tab of restored) {
        next = openTab(next, { path: tab.path, content: tab.content, language: tab.language })
      }
      if (restoreActive) {
        const active = normalizeRelativePath(restoreActive)
        if (next.tabs.some((tab) => tab.path === active)) next = activateTab(next, active)
      }
      if (token === folderTokenRef.current) setTabsState(next)
    },
    [showIgnoredFolders, onError]
  )

  const openFolderDialog = useCallback(async (): Promise<boolean> => {
    try {
      const project = await window.cometflow.project.openDialog()
      if (!project) return false
      await adoptFolder(project, [], null)
      return true
    } catch (caught) {
      onError(userMessageFromError(caught))
      return false
    }
  }, [adoptFolder, onError])

  const openFolderPath = useCallback(
    async (rawPath: string): Promise<boolean> => {
      try {
        const project = await window.cometflow.project.open(rawPath)
        await adoptFolder(project, [], null)
        return true
      } catch (caught) {
        onError(userMessageFromError(caught))
        return false
      }
    },
    [adoptFolder, onError]
  )

  const closeFolder = useCallback(async (): Promise<void> => {
    try {
      await window.cometflow.project.close()
    } catch {
      // The main process clears its root on quit anyway.
    }
    folderRef.current = null
    folderTokenRef.current += 1
    setFolder(null)
    setTree({})
    setExpanded(new Set<string>())
    setSelection(null)
    setNotice(null)
    setTabsState(createEmptyTabs())
  }, [])

  // Restore the last session once on startup: folder, open tabs, active tab.
  useEffect(() => {
    let cancelled = false

    const restore = async (): Promise<void> => {
      try {
        const session: EditorSession = await window.cometflow.editorSession.load()
        if (cancelled) return

        if (session.folderPath) {
          try {
            const project = await window.cometflow.project.open(session.folderPath)
            if (cancelled) return
            await adoptFolder(project, session.openTabs, session.activeTab)
          } catch {
            if (!cancelled) {
              showNotice(
                'Last folder is not available',
                `Could not open "${session.folderPath}". Open a folder to start editing.`
              )
            }
          }
        }
      } catch {
        // A missing or unreadable session file simply starts with an empty editor.
      } finally {
        if (!cancelled) setReady(true)
      }
    }

    void restore()
    return () => {
      cancelled = true
    }
  }, [adoptFolder, showNotice])

  // Save the session (last folder, open tabs, active tab) after a short pause.
  useEffect(() => {
    if (!ready) return

    const snapshot: EditorSession = {
      folderPath: folder?.path ?? null,
      openTabs: tabsState.tabs.map((tab) => tab.path),
      activeTab: tabsState.activePath
    }
    const timer = window.setTimeout(() => {
      window.cometflow.editorSession.save(snapshot).catch(() => undefined)
    }, SESSION_SAVE_DEBOUNCE_MS)

    return () => window.clearTimeout(timer)
  }, [ready, folder?.path, tabsState.tabs, tabsState.activePath])

  // Reload the tree when the "show ignored folders" setting changes.
  const initialIgnoredRef = useRef(showIgnoredFolders)
  useEffect(() => {
    if (initialIgnoredRef.current === showIgnoredFolders) return
    initialIgnoredRef.current = showIgnoredFolders

    if (!showIgnoredFolders) {
      setExpanded((previous) => {
        const next = new Set<string>()
        for (const key of previous) {
          if (!key.split('/').some((part) => isIgnoredFolderName(part))) next.add(key)
        }
        return next
      })
    }
    if (folderRef.current) void refreshTree()
  }, [showIgnoredFolders, refreshTree])

  /* ------------------------------------------------------------------------ */
  /* Tabs and files                                                           */
  /* ------------------------------------------------------------------------ */

  const openFile = useCallback(
    async (rawRelativePath: string): Promise<void> => {
      const relativePath = normalizeRelativePath(rawRelativePath)
      if (relativePath.length === 0 || !folderRef.current) return

      if (tabsRef.current.tabs.some((tab) => tab.path === relativePath)) {
        setTabsState((previous) => activateTab(previous, relativePath))
        return
      }

      try {
        const file = await window.cometflow.project.readFile(relativePath)
        const path = normalizeRelativePath(file.path)
        setTabsState((previous) =>
          openTab(previous, { path, content: file.content, language: languageForFile(path) })
        )
        setNotice(null)
      } catch (caught) {
        showNotice(baseName(relativePath), userMessageFromError(caught))
      }
    },
    [showNotice]
  )

  const reloadFile = useCallback(
    async (rawRelativePath: string): Promise<void> => {
      const relativePath = normalizeRelativePath(rawRelativePath)
      if (relativePath.length === 0 || !folderRef.current) return
      const existing = tabsRef.current.tabs.find((tab) => tab.path === relativePath)
      if (!existing) return
      if (isTabDirty(existing)) {
        showNotice(
          baseName(relativePath),
          'The file changed on disk, but this tab has unsaved changes. Save or discard them, then reopen the file.'
        )
        return
      }
      try {
        const file = await window.cometflow.project.readFile(relativePath)
        setTabsState((previous) => ({
          ...previous,
          tabs: previous.tabs.map((tab) =>
            tab.path === relativePath
              ? { ...tab, content: file.content, savedContent: file.content, language: languageForFile(relativePath) }
              : tab
          )
        }))
      } catch (caught) {
        showNotice(baseName(relativePath), userMessageFromError(caught))
      }
    },
    [showNotice]
  )

  const createFile = useCallback(
    async (parentDir: string, name: string): Promise<string | null> => {
      try {
        const created = await window.cometflow.project.createFile(
          normalizeRelativePath(parentDir),
          name
        )
        const path = normalizeRelativePath(created.path)
        const parent = parentDirectory(path)

        await refreshTree()
        if (parent !== '') {
          setExpanded((previous) => new Set(previous).add(parent))
          await loadDirectory(parent)
        }
        setSelection({ path, kind: 'file' })
        await openFile(path)
        return path
      } catch (caught) {
        onError(userMessageFromError(caught))
        return null
      }
    },
    [refreshTree, loadDirectory, openFile, onError]
  )

  const createFolder = useCallback(
    async (parentDir: string, name: string): Promise<string | null> => {
      try {
        const created = await window.cometflow.project.createFolder(
          normalizeRelativePath(parentDir),
          name
        )
        const path = normalizeRelativePath(created.path)

        await refreshTree()
        setExpanded((previous) => new Set(previous).add(path))
        await loadDirectory(path)
        setSelection({ path, kind: 'directory' })
        return path
      } catch (caught) {
        onError(userMessageFromError(caught))
        return null
      }
    },
    [refreshTree, loadDirectory, onError]
  )

  const renameEntry = useCallback(
    async (rawRelativePath: string, newName: string): Promise<string | null> => {
      const oldPath = normalizeRelativePath(rawRelativePath)
      try {
        const result = await window.cometflow.project.rename(oldPath, newName)
        const newPath = normalizeRelativePath(result.path)

        setTabsState((previous) => {
          let next = renameTabsPath(previous, oldPath, newPath)
          if (next.tabs.some((tab) => tab.path === newPath)) {
            next = setTabLanguage(next, newPath, languageForFile(newPath))
          }
          return next
        })

        const nextExpanded = new Set<string>()
        for (const key of expandedRef.current) {
          const mapped =
            key === oldPath
              ? newPath
              : key.startsWith(`${oldPath}/`)
                ? `${newPath}${key.slice(oldPath.length)}`
                : key
          nextExpanded.add(mapped === oldPath ? newPath : mapped)
        }
        setExpanded(nextExpanded)

        setSelection((previous) =>
          previous && isSameOrInside(previous.path, oldPath)
            ? {
                path:
                  previous.path === oldPath
                    ? newPath
                    : `${newPath}${previous.path.slice(oldPath.length)}`,
                kind: previous.kind
              }
            : previous
        )

        await refreshTree(['', ...Array.from(nextExpanded)])
        return newPath
      } catch (caught) {
        onError(userMessageFromError(caught))
        return null
      }
    },
    [refreshTree, onError]
  )

  const deleteEntry = useCallback(
    async (rawRelativePath: string): Promise<boolean> => {
      const target = normalizeRelativePath(rawRelativePath)
      try {
        await window.cometflow.project.remove(target)

        setTabsState((previous) => closeTabsUnderPath(previous, target))
        setSelection((previous) =>
          previous && isSameOrInside(previous.path, target) ? null : previous
        )

        const nextExpanded = new Set(
          Array.from(expandedRef.current).filter((key) => !isSameOrInside(key, target))
        )
        setExpanded(nextExpanded)
        await refreshTree(['', ...Array.from(nextExpanded)])
        return true
      } catch (caught) {
        onError(userMessageFromError(caught))
        return false
      }
    },
    [refreshTree, onError]
  )

  const activate = useCallback((relativePath: string) => {
    const path = normalizeRelativePath(relativePath)
    setTabsState((previous) => activateTab(previous, path))
  }, [])

  const updateContent = useCallback((relativePath: string, content: string) => {
    setTabsState((previous) => updateTabContent(previous, relativePath, content))
  }, [])

  const saveTab = useCallback(
    async (rawRelativePath?: string): Promise<boolean> => {
      const state = tabsRef.current
      const path = rawRelativePath ? normalizeRelativePath(rawRelativePath) : state.activePath
      if (!path) return false

      const tab = state.tabs.find((item) => item.path === path)
      if (!tab) return false
      if (!isTabDirty(tab)) return true

      let content = tab.content
      if (formatOnSave) {
        try {
          const formatted = await window.cometflow.format.document({
            path,
            language: tab.language,
            content
          })
          content = formatted.content
          setTabsState((previous) => updateTabContent(previous, path, content))
        } catch (caught) {
          onError(userMessageFromError(caught))
        }
      }
      try {
        await window.cometflow.project.writeFile(path, content)
        // Saved text is what was sent. If the user kept typing, the tab stays dirty.
        setTabsState((previous) => markTabSaved(previous, path, content))
        return true
      } catch (caught) {
        onError(userMessageFromError(caught))
        return false
      }
    },
    [formatOnSave, onError]
  )

  const saveAll = useCallback(async (): Promise<void> => {
    for (const tab of tabsRef.current.tabs) {
      if (isTabDirty(tab)) await saveTab(tab.path)
    }
  }, [saveTab])

  const closeTab = useCallback((relativePath: string) => {
    const path = normalizeRelativePath(relativePath)
    setTabsState((previous) => closeTabState(previous, path))
  }, [])

  const closeAllTabs = useCallback(() => {
    setTabsState(createEmptyTabs())
  }, [])

  const closeOtherTabsAction = useCallback((relativePath: string) => {
    const path = normalizeRelativePath(relativePath)
    setTabsState((previous) => closeOtherTabs(previous, path))
  }, [])

  const closeTabsToRightAction = useCallback((relativePath: string) => {
    const path = normalizeRelativePath(relativePath)
    setTabsState((previous) => closeTabsToRight(previous, path))
  }, [])

  const closeSavedTabsAction = useCallback(() => {
    setTabsState((previous) => closeSavedTabs(previous))
  }, [])

  const pinTabAction = useCallback((relativePath: string) => {
    const path = normalizeRelativePath(relativePath)
    setTabsState((previous) => pinTab(previous, path))
  }, [])

  const searchFiles = useCallback(async (): Promise<string[]> => {
    if (!folderRef.current) return []
    try {
      const result = await window.cometflow.project.searchFiles(showIgnoredFolders)
      return result.files
    } catch (caught) {
      onError(userMessageFromError(caught))
      return []
    }
  }, [showIgnoredFolders, onError])

  const { tabs, activePath } = tabsState
  const activeTab = useMemo(
    () => tabs.find((tab) => tab.path === activePath) ?? null,
    [tabs, activePath]
  )

  return {
    ready,
    folder,
    tabsState,
    tabs,
    activeTab,
    notice,
    tree,
    expanded,
    loadingDirs,
    selection,
    select: setSelection,
    toggleDir,
    revealPath,
    refreshTree,
    collapseAll,
    dismissNotice,
    showNotice,
    openFolderDialog,
    openFolderPath,
    closeFolder,
    openFile,
    reloadFile,
    createFile,
    createFolder,
    renameEntry,
    deleteEntry,
    activate,
    updateContent,
    saveTab,
    saveAll,
    closeTab,
    closeAllTabs,
    closeOtherTabs: closeOtherTabsAction,
    closeTabsToRight: closeTabsToRightAction,
    closeSavedTabs: closeSavedTabsAction,
    pinTab: pinTabAction,
    searchFiles
  }
}
