import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  CircleExclamationPoint,
  FilePen,
  FilePlus,
  FolderOpen,
  FolderPlus,
  Map as MapIcon,
  Moon,
  RefreshCw,
  Save,
  Search,
  SquareTerminal,
  Sun,
  TextWrap,
  Trash2,
  WandSparkles,
  X,
  Puzzle
} from 'lucide-react'
import type { AppSettings, ProjectEntryKind } from '@shared/contracts'
import { dirtyTabs, isTabDirty } from '@shared/editor'
import { detectPackageManager, parseNodeVersionRequirement } from '@shared/project-tools'
import { expandSnippet } from '@shared/snippets'
import {
  baseName,
  filterFilesByQuery,
  isSameOrInside,
  parentDirectory,
  validateEntryName
} from '@shared/project'
import {
  MAX_EDITOR_FONT_SIZE,
  MIN_EDITOR_FONT_SIZE,
  clampEditorFontSize
} from '@shared/settings'
import {
  resolveAutocompleteModel,
  isAutocompleteAvailable,
  autocompleteStatusReason
} from '@shared/autocomplete'
import { CometMark } from '@renderer/app-shell/Brand'
import { ConfirmDialog, PromptDialog } from './dialogs'
import { Explorer } from './Explorer'
import { MonacoEditor, type EditorCursor, type EditorHandle, type EditorProblem } from './MonacoEditor'
import { MarkdownPreview } from './MarkdownPreview'
import { NotebookViewer } from './NotebookViewer'
import { ProblemsPanel } from './ProblemsPanel'
import { InlineEdit } from './InlineEdit'
import { QuickPick, type QuickPickItem } from './QuickPick'
import { SearchView } from './SearchView'
import { StatusBar } from './StatusBar'
import { TabBar } from './TabBar'
import { TerminalPanel } from '@renderer/terminal/TerminalPanel'
import { useTerminal } from '@renderer/terminal/useTerminal'
import { FileTypeIcon } from './fileIcons'
import type { EditorWorkspaceController } from './useEditorWorkspace'
import './editor.css'

interface EditorWorkspaceProps {
  controller: EditorWorkspaceController
  settings: AppSettings
  onChangeSettings: (patch: Partial<AppSettings>) => void
  onOpenSettings: () => void
  installedModels: string[]
  ollamaOnline: boolean
}

interface ConfirmRequest {
  title: string
  message: string
  confirmLabel: string
  danger?: boolean
}

interface PromptRequest {
  title: string
  label: string
  initialValue: string
  confirmLabel: string
  help?: string
}

interface CommandItem {
  id: string
  label: string
  group: string
  shortcut?: string
  icon: ReactNode
  keywords?: string
  run: () => void
}

interface PendingLocation {
  path: string
  line: number
  column: number
}

const IS_MAC = window.cometflow.platform === 'darwin'
const MOD_KEY = IS_MAC ? '⌘' : 'Ctrl'

export function EditorWorkspace({
  controller,
  settings,
  onChangeSettings,
  onOpenSettings,
  installedModels,
  ollamaOnline
}: EditorWorkspaceProps) {
  const { folder, tabs, tabsState, activeTab, notice, tree, expanded, selection } = controller

  const editorRef = useRef<EditorHandle>(null)

  const [cursor, setCursor] = useState<EditorCursor | null>(null)
  const [monacoProblems, setMonacoProblems] = useState<EditorProblem[]>([])
  const [eslintProblems, setEslintProblems] = useState<EditorProblem[]>([])
  const [problemsOpen, setProblemsOpen] = useState(false)
  const [previewMode, setPreviewMode] = useState(false)
  const [inlineEditOpen, setInlineEditOpen] = useState(false)
  const [inlineEditNotice, setInlineEditNotice] = useState<string | null>(null)

  const problems = useMemo(() => {
    const combined = [...monacoProblems, ...eslintProblems]
    combined.sort(
      (left, right) =>
        left.path.localeCompare(right.path) || left.line - right.line || left.column - right.column
    )
    return combined
  }, [monacoProblems, eslintProblems])
  const [searchOpen, setSearchOpen] = useState(false)
  const terminal = useTerminal(folder?.path ?? null)
  const [envLabel, setEnvLabel] = useState<string | null>(null)
  const [envCommands, setEnvCommands] = useState<string[]>([])
  const [processMetrics, setProcessMetrics] = useState<{ ramBytes: number; cpuPercent: number } | null>(null)

  useEffect(() => {
    const timer = window.setInterval(() => {
      void window.cometflow.process.metrics().then(setProcessMetrics)
    }, 3000)
    void window.cometflow.process.metrics().then(setProcessMetrics)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!folder) { setEnvLabel(null); setEnvCommands([]); return }
    void (async () => {
      try {
        const entries = await window.cometflow.project.list('.', false) as { name: string }[]
        const files = entries.map((entry) => entry.name)
        const pm = detectPackageManager(files)
        let nodeReq: string | null = null
        try { nodeReq = parseNodeVersionRequirement((await window.cometflow.project.readFile('.nvmrc')).content) } catch { nodeReq = null }
        if (!nodeReq) {
          try { nodeReq = parseNodeVersionRequirement((await window.cometflow.project.readFile('.node-version')).content) } catch { nodeReq = null }
        }
        const venv = files.includes('.venv') || files.includes('venv')
        const label = `${pm} · node ${nodeReq ?? 'current'}${venv ? ' · venv' : ''}`
        const commands = []
        if (!venv) commands.push('python -m venv .venv')
        if (nodeReq) commands.push(`nvm use ${nodeReq}`)
        setEnvLabel(label)
        setEnvCommands(commands)
      } catch {
        setEnvLabel(null)
      }
    })()
  }, [folder])
  const [quickOpenOpen, setQuickOpenOpen] = useState(false)
  const [quickFiles, setQuickFiles] = useState<string[] | null>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [extensionCommands, setExtensionCommands] = useState<{ extensionId: string; id: string; title: string }[]>([])
  const [pendingLocation, setPendingLocation] = useState<PendingLocation | null>(null)

  const [confirmState, setConfirmState] = useState<ConfirmRequest | null>(null)
  const confirmResolverRef = useRef<((value: boolean) => void) | null>(null)
  const [promptState, setPromptState] = useState<PromptRequest | null>(null)
  const promptResolverRef = useRef<((value: string | null) => void) | null>(null)

  const askConfirm = useCallback((request: ConfirmRequest): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      confirmResolverRef.current = resolve
      setConfirmState(request)
    })
  }, [])

  const settleConfirm = useCallback((value: boolean) => {
    confirmResolverRef.current?.(value)
    confirmResolverRef.current = null
    setConfirmState(null)
  }, [])

  const askPrompt = useCallback((request: PromptRequest): Promise<string | null> => {
    return new Promise<string | null>((resolve) => {
      promptResolverRef.current = resolve
      setPromptState(request)
    })
  }, [])

  const settlePrompt = useCallback((value: string | null) => {
    promptResolverRef.current?.(value)
    promptResolverRef.current = null
    setPromptState(null)
  }, [])

  const toggleTheme = useCallback(() => {
    onChangeSettings({ editorTheme: settings.editorTheme === 'dark' ? 'light' : 'dark' })
  }, [onChangeSettings, settings.editorTheme])

  const toggleWordWrap = useCallback(() => {
    onChangeSettings({ editorWordWrap: !settings.editorWordWrap })
  }, [onChangeSettings, settings.editorWordWrap])

  const toggleMinimap = useCallback(() => {
    onChangeSettings({ editorMinimap: !settings.editorMinimap })
  }, [onChangeSettings, settings.editorMinimap])

  const changeFontSize = useCallback(
    (delta: number) => {
      onChangeSettings({ editorFontSize: clampEditorFontSize(settings.editorFontSize + delta) })
    },
    [onChangeSettings, settings.editorFontSize]
  )

  const openQuickOpen = useCallback(() => {
    if (!folder) return
    setPaletteOpen(false)
    setQuickOpenOpen(true)
    setQuickFiles(null)
    void controller.searchFiles().then((files) => setQuickFiles(files))
  }, [controller, folder])

  const openPalette = useCallback(() => {
    setQuickOpenOpen(false)
    setPaletteOpen(true)
  }, [])

  const openSearch = useCallback(() => {
    if (!folder) return
    setSearchOpen(true)
  }, [folder])

  const closeSearch = useCallback(() => setSearchOpen(false), [])

  const handleOpenMatch = useCallback(
    (path: string, line: number, column: number) => {
      void controller.openFile(path).then(() => {
        void controller.revealPath(path)
        setPendingLocation({ path, line, column })
      })
    },
    [controller]
  )

  const handleSearchReplaced = useCallback(
    (paths: string[]) => {
      void controller.refreshTree()
      for (const path of paths) void controller.reloadFile(path)
    },
    [controller]
  )

  useEffect(() => {
    if (!folder) setSearchOpen(false)
  }, [folder])

  const quickItems = useMemo<QuickPickItem[]>(
    () =>
      (quickFiles ?? []).map((path) => {
        const name = baseName(path)
        return {
          id: path,
          label: name,
          detail: parentDirectory(path),
          icon: <FileTypeIcon name={name} size={14} />
        }
      }),
    [quickFiles]
  )

  const rankQuickFiles = useCallback(
    (items: QuickPickItem[], query: string): QuickPickItem[] => {
      const byId = new Map(items.map((item) => [item.id, item]))
      return filterFilesByQuery(
        items.map((item) => item.id),
        query,
        50
      )
        .map((id) => byId.get(id))
        .filter((item): item is QuickPickItem => item !== undefined)
    },
    []
  )

  const handleQuickPickFile = useCallback(
    (path: string) => {
      setQuickOpenOpen(false)
      void controller.openFile(path).then(() => controller.revealPath(path))
    },
    [controller]
  )

  const handleOpenFolder = useCallback(async () => {
    if (dirtyTabs(controller.tabsState).length > 0) {
      const ok = await askConfirm({
        title: 'Open another folder?',
        message:
          'Some open tabs have unsaved changes. Opening another folder closes them and those changes will be lost.',
        confirmLabel: 'Discard changes and open',
        danger: true
      })
      if (!ok) return
    }
    await controller.openFolderDialog()
  }, [controller, askConfirm])

  const handleCloseFolder = useCallback(async () => {
    if (!folder) return
    if (dirtyTabs(controller.tabsState).length > 0) {
      const ok = await askConfirm({
        title: 'Close this folder?',
        message:
          'Some open tabs have unsaved changes. Closing the folder closes them and those changes will be lost.',
        confirmLabel: 'Discard changes and close',
        danger: true
      })
      if (!ok) return
    }
    await controller.closeFolder()
  }, [controller, folder, askConfirm])

  const defaultTargetDirectory = selection
    ? selection.kind === 'directory'
      ? selection.path
      : parentDirectory(selection.path)
    : ''

  const handleNewFile = useCallback(
    async (dir?: string) => {
      if (!folder) return
      const target = dir ?? defaultTargetDirectory
      const where = target === '' ? folder.name : target
      const name = await askPrompt({
        title: 'New file',
        label: `File name in ${where}`,
        initialValue: '',
        confirmLabel: 'Create file',
        help: 'For example app.ts, notes.md, or config.json.'
      })
      if (name === null) return

      const created = await controller.createFile(target, name)
      if (created) editorRef.current?.focus()
    },
    [controller, defaultTargetDirectory, folder, askPrompt]
  )

  const handleNewFolder = useCallback(
    async (dir?: string) => {
      if (!folder) return
      const target = dir ?? defaultTargetDirectory
      const where = target === '' ? folder.name : target
      const name = await askPrompt({
        title: 'New folder',
        label: `Folder name in ${where}`,
        initialValue: '',
        confirmLabel: 'Create folder'
      })
      if (name === null) return
      await controller.createFolder(target, name)
    },
    [controller, defaultTargetDirectory, folder, askPrompt]
  )

  const handleRename = useCallback(
    async (path: string, kind: ProjectEntryKind) => {
      const name = await askPrompt({
        title: kind === 'directory' ? 'Rename folder' : 'Rename file',
        label: 'New name',
        initialValue: baseName(path),
        confirmLabel: 'Rename'
      })
      if (name === null || name.trim() === baseName(path)) return
      await controller.renameEntry(path, name)
    },
    [controller, askPrompt]
  )

  const handleDelete = useCallback(
    async (path: string, kind: ProjectEntryKind) => {
      const name = baseName(path)
      const openUnder = tabs.filter((tab) => isSameOrInside(tab.path, path))
      const dirtyUnder = openUnder.filter(isTabDirty).length

      const details: string[] = []
      if (openUnder.length > 0) {
        details.push(
          `${openUnder.length} open ${openUnder.length === 1 ? 'tab' : 'tabs'} will close`
        )
      }
      if (dirtyUnder > 0) {
        details.push(
          `${dirtyUnder} ${dirtyUnder === 1 ? 'has' : 'have'} unsaved changes`
        )
      }

      const message =
        kind === 'directory'
          ? `Delete the folder "${name}" and everything inside it?${details.length > 0 ? ` ${details.join('; ')}.` : ''} This cannot be undone.`
          : `Delete "${name}"?${details.length > 0 ? ` ${details.join('; ')}.` : ''} This cannot be undone.`

      const ok = await askConfirm({
        title: kind === 'directory' ? 'Delete folder?' : 'Delete file?',
        message,
        confirmLabel: 'Delete',
        danger: true
      })
      if (ok) await controller.deleteEntry(path)
    },
    [controller, tabs, askConfirm]
  )

  const handleCloseTab = useCallback(
    async (path: string) => {
      const tab = tabs.find((item) => item.path === path)
      if (!tab) return

      if (isTabDirty(tab)) {
        const ok = await askConfirm({
          title: 'Close without saving?',
          message: `"${baseName(path)}" has unsaved changes. If you close it now, those changes will be lost.`,
          confirmLabel: 'Close without saving',
          danger: true
        })
        if (!ok) return
      }
      controller.closeTab(path)
    },
    [controller, tabs, askConfirm]
  )

  const handleCloseAllTabs = useCallback(async () => {
    const dirty = dirtyTabs(controller.tabsState)
    if (dirty.length > 0) {
      const ok = await askConfirm({
        title: 'Close all tabs?',
        message: `${dirty.length} ${dirty.length === 1 ? 'tab has' : 'tabs have'} unsaved changes. If you close them now, those changes will be lost.`,
        confirmLabel: 'Close all without saving',
        danger: true
      })
      if (!ok) return
    }
    controller.closeAllTabs()
  }, [controller, askConfirm])

  const handleProblemSelect = useCallback(
    (problem: EditorProblem) => {
      void controller.openFile(problem.path).then(() => {
        setPendingLocation({ path: problem.path, line: problem.line, column: problem.column })
      })
    },
    [controller]
  )

  useEffect(() => {
    if (!pendingLocation) return
    if (activeTab?.path !== pendingLocation.path) return

    const timer = window.setTimeout(() => {
      editorRef.current?.goTo(pendingLocation.line, pendingLocation.column)
      setPendingLocation(null)
    }, 60)
    return () => window.clearTimeout(timer)
  }, [pendingLocation, activeTab?.path])

  useEffect(() => {
    void window.cometflow.extensions.getCommands().then(setExtensionCommands).catch(() => undefined)
  }, [])

  const commands = useMemo<CommandItem[]>(() => {
    const hasFolder = folder !== null
    const hasActive = activeTab !== null
    const activePath = tabsState.activePath
    const dirtyCount = dirtyTabs(tabsState).length
    const selected = selection

    return [
      {
        id: 'save',
        label: 'Save File',
        group: 'File',
        shortcut: `${MOD_KEY}+S`,
        icon: <Save size={15} />,
        keywords: 'write disk',
        run: () => {
          void controller.saveTab()
        }
      },
      {
        id: 'save-all',
        label: 'Save All Files',
        group: 'File',
        shortcut: `${MOD_KEY}+Shift+S`,
        icon: <Save size={15} />,
        keywords: 'write disk',
        run: () => {
          void controller.saveAll()
        }
      },
      {
        id: 'close-tab',
        label: 'Close Tab',
        group: 'File',
        shortcut: `${MOD_KEY}+W`,
        icon: <X size={15} />,
        keywords: 'file',
        run: () => {
          if (activePath) void handleCloseTab(activePath)
        }
      },
      {
        id: 'close-all-tabs',
        label: 'Close All Tabs',
        group: 'File',
        icon: <X size={15} />,
        keywords: 'files',
        run: () => {
          void handleCloseAllTabs()
        }
      },
      {
        id: 'close-other-tabs',
        label: 'Close Other Tabs',
        group: 'File',
        icon: <X size={15} />,
        keywords: 'tabs',
        run: () => {
          if (activePath) controller.closeOtherTabs(activePath)
        }
      },
      {
        id: 'close-tabs-right',
        label: 'Close Tabs to the Right',
        group: 'File',
        icon: <X size={15} />,
        keywords: 'tabs',
        run: () => {
          if (activePath) controller.closeTabsToRight(activePath)
        }
      },
      {
        id: 'close-saved-tabs',
        label: 'Close Saved Tabs',
        group: 'File',
        icon: <X size={15} />,
        keywords: 'tabs',
        run: () => controller.closeSavedTabs()
      },
      {
        id: 'pin-tab',
        label: 'Pin Tab',
        group: 'File',
        icon: <FilePlus size={15} />,
        keywords: 'tabs',
        run: () => {
          if (activePath) controller.pinTab(activePath)
        }
      },
      {
        id: 'quick-open',
        label: 'Quick Open File…',
        group: 'Go',
        shortcut: `${MOD_KEY}+P`,
        icon: <Search size={15} />,
        keywords: 'find jump search',
        run: openQuickOpen
      },
      {
        id: 'find',
        label: 'Find in File',
        group: 'Go',
        shortcut: `${MOD_KEY}+F`,
        icon: <Search size={15} />,
        keywords: 'search replace',
        run: () => editorRef.current?.find()
      },
      ...settings.snippets.map((snippet) => ({
        id: `snippet-${snippet.prefix}`,
        label: `Insert Snippet: ${snippet.name}`,
        group: 'Snippet',
        icon: <FilePlus size={15} />,
        keywords: snippet.prefix,
        run: () => editorRef.current?.insertText(expandSnippet(snippet, {}))
      })),
      {
        id: 'problems',
        label: 'Toggle Problems Panel',
        group: 'View',
        icon: <CircleExclamationPoint size={15} />,
        keywords: 'errors warnings diagnostics',
        run: () => setProblemsOpen((value) => !value)
      },
      {
        id: 'word-wrap',
        label: settings.editorWordWrap ? 'Turn Word Wrap Off' : 'Turn Word Wrap On',
        group: 'View',
        icon: <TextWrap size={15} />,
        keywords: 'lines',
        run: toggleWordWrap
      },
      {
        id: 'minimap',
        label: settings.editorMinimap ? 'Hide Minimap' : 'Show Minimap',
        group: 'View',
        icon: <MapIcon size={15} />,
        keywords: 'overview',
        run: toggleMinimap
      },
      {
        id: 'theme',
        label: settings.editorTheme === 'dark' ? 'Use Light Editor Theme' : 'Use Dark Editor Theme',
        group: 'View',
        icon: settings.editorTheme === 'dark' ? <Sun size={15} /> : <Moon size={15} />,
        keywords: 'color dark light',
        run: toggleTheme
      },
      {
        id: 'font-up',
        label: 'Increase Font Size',
        group: 'View',
        icon: <FilePen size={15} />,
        keywords: 'zoom bigger text',
        run: () => changeFontSize(1)
      },
      {
        id: 'font-down',
        label: 'Decrease Font Size',
        group: 'View',
        icon: <FilePen size={15} />,
        keywords: 'zoom smaller text',
        run: () => changeFontSize(-1)
      },
      {
        id: 'open-folder',
        label: 'Open Folder…',
        group: 'Folder',
        icon: <FolderOpen size={15} />,
        keywords: 'project directory workspace',
        run: () => {
          void handleOpenFolder()
        }
      },
      {
        id: 'close-folder',
        label: 'Close Folder',
        group: 'Folder',
        icon: <X size={15} />,
        keywords: 'project',
        run: () => {
          void handleCloseFolder()
        }
      },
      {
        id: 'new-file',
        label: 'New File…',
        group: 'Folder',
        icon: <FilePlus size={15} />,
        keywords: 'create add',
        run: () => {
          void handleNewFile()
        }
      },
      {
        id: 'new-folder',
        label: 'New Folder…',
        group: 'Folder',
        icon: <FolderPlus size={15} />,
        keywords: 'create directory',
        run: () => {
          void handleNewFolder()
        }
      },
      {
        id: 'rename',
        label: 'Rename Selected…',
        group: 'Folder',
        icon: <FilePen size={15} />,
        keywords: 'move',
        run: () => {
          if (selected) void handleRename(selected.path, selected.kind)
        }
      },
      {
        id: 'delete',
        label: 'Delete Selected…',
        group: 'Folder',
        icon: <Trash2 size={15} />,
        keywords: 'remove trash',
        run: () => {
          if (selected) void handleDelete(selected.path, selected.kind)
        }
      },
      {
        id: 'refresh',
        label: 'Refresh Explorer',
        group: 'Folder',
        icon: <RefreshCw size={15} />,
        keywords: 'reload',
        run: () => {
          void controller.refreshTree()
        }
      },
      {
        id: 'ignored',
        label: settings.showIgnoredFolders ? 'Hide Ignored Folders' : 'Show Ignored Folders',
        group: 'Folder',
        icon: <FolderOpen size={15} />,
        keywords: 'node_modules git dist build noise',
        run: () => onChangeSettings({ showIgnoredFolders: !settings.showIgnoredFolders })
      },
      {
        id: 'search-folder',
        label: 'Search in Folder…',
        group: 'Search',
        shortcut: `${MOD_KEY}+${IS_MAC ? '⇧' : 'Shift'}+F`,
        icon: <Search size={15} />,
        keywords: 'find replace grep project',
        run: openSearch
      },
      {
        id: 'toggle-terminal',
        label: 'Toggle Terminal',
        group: 'Terminal',
        shortcut: `${MOD_KEY}+\``,
        icon: <SquareTerminal size={15} />,
        keywords: 'shell console powershell bash',
        run: () => terminal.toggle()
      },
      ...terminal.commands.map((command) => ({
        id: `run-${command.id}`,
        label: `Run: ${command.label}`,
        group: 'Terminal',
        icon: <SquareTerminal size={15} />,
        keywords: `terminal run ${command.description}`,
        run: () => {
          void terminal.runCommand(command.command)
        }
      })),
      ...extensionCommands.map((command) => ({
        id: `ext:${command.extensionId}:${command.id}`,
        label: command.title,
        group: 'Extension',
        icon: <Puzzle size={15} />,
        keywords: `extension ${command.extensionId}`,
        run: () => {
          void window.cometflow.extensions.runCommand(`ext:${command.extensionId}:${command.id}`)
        }
      }))
    ]
      .filter((command) => {
        if (command.id === 'search-folder' || command.id === 'toggle-terminal' || command.id.startsWith('run-')) {
          return hasFolder
        }
        switch (command.id) {
          case 'save':
          case 'close-tab':
          case 'find':
            return hasActive
          case 'save-all':
            return dirtyCount > 0
          case 'close-all-tabs':
            return tabs.length > 0
          case 'quick-open':
          case 'close-folder':
          case 'new-file':
          case 'new-folder':
          case 'refresh':
            return hasFolder
          case 'rename':
          case 'delete':
            return selected !== null
          case 'font-up':
            return settings.editorFontSize < MAX_EDITOR_FONT_SIZE
          case 'font-down':
            return settings.editorFontSize > MIN_EDITOR_FONT_SIZE
          default:
            return true
        }
      })
      .map((command) => ({ ...command }))
  }, [
    activeTab,
    changeFontSize,
    controller,
    folder,
    handleCloseAllTabs,
    handleCloseFolder,
    handleCloseTab,
    handleDelete,
    handleNewFile,
    handleNewFolder,
    handleOpenFolder,
    handleRename,
    onChangeSettings,
    openQuickOpen,
    openSearch,
    selection,
    settings.editorFontSize,
    settings.editorMinimap,
    settings.editorTheme,
    settings.editorWordWrap,
    settings.showIgnoredFolders,
    settings.snippets,
    tabs.length,
    tabsState,
    terminal,
    extensionCommands,
    toggleMinimap,
    toggleTheme,
    toggleWordWrap
  ])

  const paletteItems = useMemo<QuickPickItem[]>(
    () =>
      commands.map((command) => ({
        id: command.id,
        label: command.label,
        detail: command.group,
        hint: command.shortcut,
        icon: command.icon,
        searchText: `${command.group} ${command.label} ${command.keywords ?? ''}`
      })),
    [commands]
  )

  const handlePalettePick = useCallback(
    (item: QuickPickItem) => {
      const command = commands.find((entry) => entry.id === item.id)
      if (!command) return
      setPaletteOpen(false)
      command.run()
    },
    [commands]
  )

  const keyboardRef = useRef({
    overlayOpen: false,
    activePath: null as string | null,
    hasActiveTab: false,
    saveActive: () => undefined as void,
    saveAll: () => undefined as void,
    closeTab: (_path: string) => undefined as void,
    openQuickOpen: () => undefined as void,
    openPalette: () => undefined as void,
    openSearch: () => undefined as void,
    toggleTerminal: () => undefined as void,
    find: () => undefined as void
  })

  useEffect(() => {
    keyboardRef.current = {
      overlayOpen: quickOpenOpen || paletteOpen || confirmState !== null || promptState !== null,
      activePath: tabsState.activePath,
      hasActiveTab: activeTab !== null,
      saveActive: () => {
        void controller.saveTab()
      },
      saveAll: () => {
        void controller.saveAll()
      },
      closeTab: (path: string) => {
        void handleCloseTab(path)
      },
      openQuickOpen,
      openPalette,
      openSearch,
      toggleTerminal: () => terminal.toggle(),
      find: () => editorRef.current?.find()
    }
  })

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return

      const actions = keyboardRef.current
      if (actions.overlayOpen) return

      const key = event.key.toLowerCase()
      if (key === 's') {
        event.preventDefault()
        event.stopPropagation()
        if (event.shiftKey) actions.saveAll()
        else actions.saveActive()
      } else if (key === 'w') {
        if (!actions.activePath) return
        event.preventDefault()
        event.stopPropagation()
        actions.closeTab(actions.activePath)
      } else if (key === 'p') {
        event.preventDefault()
        event.stopPropagation()
        if (event.shiftKey) actions.openPalette()
        else actions.openQuickOpen()
      } else if (key === 'f') {
        if (event.shiftKey) {
          event.preventDefault()
          event.stopPropagation()
          actions.openSearch()
          return
        }
        if (!actions.hasActiveTab) return
        event.preventDefault()
        event.stopPropagation()
        actions.find()
      } else if (key === '`') {
        event.preventDefault()
        event.stopPropagation()
        actions.toggleTerminal()
      }
    }

    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [])

  const sizeBytes = useMemo(
    () => (activeTab ? new TextEncoder().encode(activeTab.content).length : null),
    [activeTab]
  )

  const activePath = tabsState.activePath
  const dark = settings.editorTheme === 'dark'

  const [lspStatuses, setLspStatuses] = useState<Record<string, string>>({})
  useEffect(() => {
    const unsubscribe = window.cometflow.lsp.onStatus((event) => {
      setLspStatuses((previous) => ({ ...previous, [event.language]: event.status }))
    })
    return unsubscribe
  }, [])

  const restartLsp = useCallback(() => {
    if (!folder?.path || !activeTab) return
    const lspLanguage = activeTab.language === 'python' ? 'python' : 'typescript'
    void window.cometflow.lsp.stop({ language: lspLanguage })
    void window.cometflow.lsp.start({ language: lspLanguage, rootPath: folder.path })
  }, [folder?.path, activeTab])

  const resolvedAutocompleteModel = resolveAutocompleteModel(
    installedModels,
    settings.autocompleteModel,
    settings.selectedModel
  )
  const autocompleteAvailable = isAutocompleteAvailable(ollamaOnline, resolvedAutocompleteModel)
  const autocompleteTooltip = autocompleteStatusReason(
    settings.autocompleteEnabled,
    ollamaOnline,
    resolvedAutocompleteModel
  )

  const toggleAutocomplete = useCallback(() => {
    onChangeSettings({ autocompleteEnabled: !settings.autocompleteEnabled })
  }, [onChangeSettings, settings.autocompleteEnabled])

  return (
    <>
      {searchOpen ? (
        <SearchView onClose={closeSearch} onOpenMatch={handleOpenMatch} onReplaced={handleSearchReplaced} />
      ) : (
      <Explorer
        folder={folder}
        tree={tree}
        expanded={expanded}
        selection={selection}
        activePath={activePath}
        showIgnoredFolders={settings.showIgnoredFolders}
        onOpenFolder={() => {
          void handleOpenFolder()
        }}
        onCloseFolder={() => {
          void handleCloseFolder()
        }}
        onNewFile={(dir) => {
          void handleNewFile(dir)
        }}
        onNewFolder={(dir) => {
          void handleNewFolder(dir)
        }}
        onRename={(path, kind) => {
          void handleRename(path, kind)
        }}
        onDelete={(path, kind) => {
          void handleDelete(path, kind)
        }}
        onRefresh={() => {
          void controller.refreshTree()
        }}
        onCollapseAll={controller.collapseAll}
        onSelect={controller.select}
        onToggleDir={controller.toggleDir}
        onOpenFile={(path) => {
          void controller.openFile(path)
        }}
        onSearchFiles={controller.searchFiles}
        onOpenSettings={onOpenSettings}
      />
      )}

      <main className={`editor-main${dark ? ' editor-shell--dark' : ''}`} aria-label="Editor">
        <TabBar
          tabs={tabs}
          activePath={activePath}
          onSelect={controller.activate}
          onClose={(path) => {
            void handleCloseTab(path)
          }}
        />

        <div className="editor-breadcrumbs">
          <span>{activePath ?? 'No file open'}</span>
          {cursor && <span> · line {cursor.line}, column {cursor.column}</span>}
          <button type="button" className="btn btn--small" onClick={() => editorRef.current?.foldAll()}>Fold all</button>
          <button type="button" className="btn btn--small" onClick={() => editorRef.current?.unfoldAll()}>Unfold all</button>
          {activeTab?.path?.endsWith('.md') && (
            <button type="button" className="btn btn--small" onClick={() => setPreviewMode((value) => !value)}>{previewMode ? 'Edit' : 'Preview'}</button>
          )}
        </div>
        <div className="editor-stage">
          {activeTab?.path?.endsWith('.ipynb') ? (
            <NotebookViewer content={activeTab.content} />
          ) : previewMode && activeTab?.path?.endsWith('.md') ? (
            <MarkdownPreview content={activeTab.content} rootPath={folder?.path ?? null} />
          ) : (
            <MonacoEditor
            ref={editorRef}
            rootPath={folder?.path ?? null}
            tabs={tabs}
            activePath={activePath}
            theme={settings.editorTheme}
            wordWrap={settings.editorWordWrap}
            minimap={settings.editorMinimap}
            fontSize={settings.editorFontSize}
            tabSize={settings.editorTabSize}
            autocompleteEnabled={settings.autocompleteEnabled}
            autocompleteModel={settings.autocompleteModel}
            autocompleteMaxChars={settings.autocompleteMaxChars}
            installedModels={installedModels}
            selectedModel={settings.selectedModel}
            ollamaOnline={ollamaOnline}
            onChange={controller.updateContent}
            onCursor={setCursor}
            onProblems={setMonacoProblems}
            onSave={() => {
              void (async () => {
                const saved = await controller.saveTab()
                if (!saved || !folder?.path || !activePath) return
                if (!/\.(js|jsx|ts|tsx|mjs|cjs)$/.test(activePath)) return
                const results = await window.cometflow.eslint.lintFile({ cwd: folder.path, filePath: activePath })
                setEslintProblems((previous) => [
                  ...previous.filter((problem) => problem.path !== activePath),
                  ...(results as EditorProblem[])
                ])
              })()
            }}
            onSaveAll={() => {
              void controller.saveAll()
            }}
            onCloseTab={() => {
              if (activePath) void handleCloseTab(activePath)
            }}
            onQuickOpen={openQuickOpen}
            onCommandPalette={openPalette}
            onSearchProject={openSearch}
            onInlineEdit={() => {
              if (inlineEditOpen) {
                setInlineEditNotice('An inline edit is already open.')
                window.setTimeout(() => setInlineEditNotice(null), 2500)
                return
              }
              setInlineEditOpen(true)
            }}
          />
          )}

          {tabs.length === 0 && (
            <div className="editor-empty">
              <div className="editor-empty__card">
                <span className="editor-empty__mark">
                  <CometMark size={44} />
                </span>
                {folder ? (
                  <>
                    <h2 className="editor-empty__title">Start editing in {folder.name}</h2>
                    <p className="editor-empty__copy">
                      Pick a file in the explorer, or use quick open to jump to one by name.
                    </p>
                    <div className="editor-empty__actions">
                      <button type="button" className="btn btn--primary" onClick={openQuickOpen}>
                        <Search size={15} aria-hidden="true" />
                        Quick Open
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost"
                        onClick={() => {
                          void handleNewFile()
                        }}
                      >
                        <FilePlus size={15} aria-hidden="true" />
                        New File
                      </button>
                      <button type="button" className="btn btn--ghost" onClick={openPalette}>
                        <WandSparkles size={15} aria-hidden="true" />
                        Commands
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className="editor-empty__title">Open a folder to start editing</h2>
                    <p className="editor-empty__copy">
                      Cometflow edits files directly on this computer. Nothing is uploaded.
                    </p>
                    <div className="editor-empty__actions">
                      <button
                        type="button"
                        className="btn btn--primary"
                        onClick={() => {
                          void handleOpenFolder()
                        }}
                      >
                        <FolderOpen size={16} aria-hidden="true" />
                        Open Folder
                      </button>
                    </div>
                  </>
                )}

                <dl className="editor-empty__shortcuts">
                  <div>
                    <dt>
                      <kbd>{MOD_KEY}+P</kbd>
                    </dt>
                    <dd>Quick open a file</dd>
                  </div>
                  <div>
                    <dt>
                      <kbd>
                        {MOD_KEY}+{IS_MAC ? '⇧' : 'Shift'}+P
                      </kbd>
                    </dt>
                    <dd>Command palette</dd>
                  </div>
                  <div>
                    <dt>
                      <kbd>{MOD_KEY}+S</kbd>
                    </dt>
                    <dd>Save the current file</dd>
                  </div>
                  <div>
                    <dt>
                      <kbd>{MOD_KEY}+W</kbd>
                    </dt>
                    <dd>Close the current tab</dd>
                  </div>
                  <div>
                    <dt>
                      <kbd>{MOD_KEY}+F</kbd>
                    </dt>
                    <dd>Find in the current file</dd>
                  </div>
                  <div>
                    <dt>
                      <kbd>
                        {MOD_KEY}+{IS_MAC ? '⇧' : 'Shift'}+F
                      </kbd>
                    </dt>
                    <dd>Search and replace across the folder</dd>
                  </div>
                  <div>
                    <dt>
                      <kbd>{MOD_KEY}+`</kbd>
                    </dt>
                    <dd>Show or hide the terminal</dd>
                  </div>
                </dl>
              </div>
            </div>
          )}
        </div>

        {inlineEditNotice && (
          <div className="editor-notice" role="status">
            <span>{inlineEditNotice}</span>
          </div>
        )}

        {notice && (
          <div className="editor-notice" role="alert">
            <CircleExclamationPoint size={16} aria-hidden="true" />
            <div className="editor-notice__text">
              <strong className="editor-notice__title">{notice.title}</strong>
              <span className="editor-notice__detail">{notice.detail}</span>
            </div>
            <button
              type="button"
              className="icon-button icon-button--small"
              onClick={controller.dismissNotice}
              aria-label="Dismiss message"
              title="Dismiss"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        )}

        {problemsOpen && (
          <ProblemsPanel
            problems={problems}
            onSelect={handleProblemSelect}
            onClose={() => setProblemsOpen(false)}
            onLintProject={
              folder?.path
                ? () => {
                    void (async () => {
                      const results = await window.cometflow.eslint.lintProject({ cwd: folder.path })
                      setEslintProblems(results as EditorProblem[])
                    })()
                  }
                : undefined
            }
          />
        )}

        <TerminalPanel controller={terminal} />

        <StatusBar
          cursor={cursor}
          language={activeTab?.language ?? null}
          sizeBytes={sizeBytes}
          problems={problems}
          problemsOpen={problemsOpen}
          searchOpen={searchOpen}
          terminalOpen={terminal.open}
          theme={settings.editorTheme}
          wordWrap={settings.editorWordWrap}
          minimap={settings.editorMinimap}
          hasTab={activeTab !== null}
          autocompleteEnabled={settings.autocompleteEnabled}
          autocompleteAvailable={autocompleteAvailable}
          autocompleteTooltip={autocompleteTooltip}
          lspStatus={activeTab ? lspStatuses[activeTab.language === 'python' ? 'python' : 'typescript'] ?? null : null}
          environmentLabel={envLabel}
          environmentCommands={envCommands}
          processMetrics={processMetrics}
          onRestartLsp={restartLsp}
          onToggleAutocomplete={toggleAutocomplete}
          onToggleTheme={toggleTheme}
          onToggleWordWrap={toggleWordWrap}
          onToggleMinimap={toggleMinimap}
          onToggleProblems={() => setProblemsOpen((value) => !value)}
          onToggleSearch={() => {
            if (searchOpen) setSearchOpen(false)
            else openSearch()
          }}
          onToggleTerminal={() => terminal.toggle()}
        />
      </main>

      {quickOpenOpen && (
        <QuickPick
          ariaLabel="Quick open file"
          placeholder="Search files by name"
          emptyText={
            quickFiles !== null && quickFiles.length === 0
              ? 'This folder has no files to open.'
              : 'No files match your search.'
          }
          loading={quickFiles === null}
          items={quickItems}
          rank={rankQuickFiles}
          onPick={(item) => handleQuickPickFile(item.id)}
          onClose={() => setQuickOpenOpen(false)}
        />
      )}

      {paletteOpen && (
        <QuickPick
          ariaLabel="Command palette"
          placeholder="Type a command"
          emptyText="No commands match."
          items={paletteItems}
          onPick={handlePalettePick}
          onClose={() => setPaletteOpen(false)}
        />
      )}

      {confirmState && (
        <ConfirmDialog
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          danger={confirmState.danger}
          onConfirm={() => settleConfirm(true)}
          onCancel={() => settleConfirm(false)}
        />
      )}

      {inlineEditOpen && (
        <InlineEdit
          selectedText={
            ((window as unknown) as { __cometflowEditorSelection?: { text?: string } }).__cometflowEditorSelection?.text ?? ''
          }
          hasModel={settings.selectedModel !== null}
          onSubmit={async (instruction) => {
            const selection = ((window as unknown) as { __cometflowEditorSelection?: { path: string | null; text: string } }).__cometflowEditorSelection
            const selectedText = selection?.text ?? ''
            const requestId = crypto.randomUUID()
            return await new Promise<string>((resolve, reject) => {
              let settled = false
              let unsubscribe: () => void = () => undefined
              const finish = (callback: () => void): void => {
                if (settled) return
                settled = true
                window.clearTimeout(timer)
                unsubscribe()
                callback()
              }
              const timer = window.setTimeout(() => {
                finish(() => reject(new Error('The inline edit timed out.')))
              }, 120000)
              unsubscribe = window.cometflow.agent.onEvent((event) => {
                if (event.requestId !== requestId) return
                if (event.type === 'answer') finish(() => resolve(event.content))
                else if (event.type === 'error') {
                  finish(() => reject(new Error(event.message || 'The inline edit failed.')))
                }
              })
              void window.cometflow.agent
                .run({
                  requestId,
                  mode: 'ask',
                  prompt: `Edit the following code per instruction. Return only the replacement code.\nInstruction: ${instruction}\nCode:\n${selectedText}`,
                  scope: 'file',
                  scopePath: selection?.path ?? null,
                  openFilePath: selection?.path ?? null,
                  customAgent: null
                })
                .catch((caught: unknown) => {
                  finish(() => reject(caught instanceof Error ? caught : new Error(String(caught))))
                })
            })
          }}
          onAccept={(result) => {
            editorRef.current?.insertText(result)
            editorRef.current?.focus()
            setInlineEditOpen(false)
          }}
          onReject={() => {
            editorRef.current?.focus()
            setInlineEditOpen(false)
          }}
          onClose={() => setInlineEditOpen(false)}
          onOpenSettings={onOpenSettings}
        />
      )}

      {promptState && (
        <PromptDialog
          title={promptState.title}
          label={promptState.label}
          initialValue={promptState.initialValue}
          confirmLabel={promptState.confirmLabel}
          help={promptState.help}
          validate={validateEntryName}
          onSubmit={(value) => settlePrompt(value)}
          onCancel={() => settlePrompt(null)}
        />
      )}
    </>
  )
}
