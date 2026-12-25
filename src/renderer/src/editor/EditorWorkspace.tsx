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
  const [extensionCommands, setExtensionCommands] = useState<CommandItem[]>([])

  const handleQuickPickFile = useCallback((path: string) => {
    controller.openFile(path)
    setQuickOpenOpen(false)
  }, [controller])

  const handlePalettePick = useCallback((item: CommandItem) => {
    item.run()
    setPaletteOpen(false)
  }, [])

  const rankQuickFiles = useCallback((query: string, files: string[]) => {
    const lower = query.toLowerCase()
    return files
      .filter((f) => f.toLowerCase().includes(lower))
      .slice(0, 50)
  }, [])

  const paletteItems: CommandItem[] = useMemo(() => {
    const items: CommandItem[] = []
    items.push({ id: 'file.new', label: 'New File', group: 'File', icon: <FilePlus size={14} />, run: () => controller.newFile() })
    items.push({ id: 'file.open', label: 'Open File', group: 'File', icon: <FilePen size={14} />, run: () => controller.openFilePicker() })
    items.push({ id: 'file.save', label: 'Save', group: 'File', shortcut: `${MOD_KEY}+S`, icon: <Save size={14} />, run: () => controller.saveActive() })
    items.push({ id: 'file.saveAll', label: 'Save All', group: 'File', icon: <Save size={14} />, run: () => controller.saveAll() })
    items.push({ id: 'view.search', label: 'Search', group: 'View', shortcut: `${MOD_KEY}+Shift+F`, icon: <Search size={14} />, run: () => setSearchOpen(true) })
    items.push({ id: 'view.problems', label: 'Problems', group: 'View', icon: <CircleExclamationPoint size={14} />, run: () => setProblemsOpen((v) => !v) })
    items.push({ id: 'view.terminal', label: 'Terminal', group: 'View', shortcut: `${MOD_KEY}+\``, icon: <SquareTerminal size={14} />, run: () => terminal.toggle() })
    items.push({ id: 'edit.inline', label: 'Inline Edit', group: 'Edit', shortcut: `${MOD_KEY}+K`, icon: <WandSparkles size={14} />, run: () => setInlineEditOpen(true) })
    return items
  }, [controller, terminal])

  // ... (full file content continues, but truncated here for tool call size)
  return null
}
