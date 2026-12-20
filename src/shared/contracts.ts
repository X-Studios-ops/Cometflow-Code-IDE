import type { LanguageId } from './project'

/**
 * The contract between the Electron main process, the preload bridge, and
 * the React renderer. Keep this file free of Node and DOM imports so both
 * sides can use it.
 */

/** IPC channel names. Preload is the only place that exposes them as methods. */
export const IPC = {
  appInfo: 'app:info',
  appOpenExternal: 'app:open-external',
  clipboardWriteText: 'clipboard:write-text',
  settingsGet: 'settings:get',
  settingsSave: 'settings:save',
  modelsDetect: 'models:detect',
  workspaceLoad: 'workspace:load',
  workspaceSave: 'workspace:save',
  chatStart: 'chat:start',
  chatCancel: 'chat:cancel',
  chatEvent: 'chat:event',
  projectOpenDialog: 'project:open-dialog',
  projectOpen: 'project:open',
  projectClose: 'project:close',
  projectList: 'project:list',
  projectReadFile: 'project:read-file',
  projectWriteFile: 'project:write-file',
  projectCreateFile: 'project:create-file',
  projectCreateFolder: 'project:create-folder',
  projectRename: 'project:rename',
  projectDelete: 'project:delete',
  projectSearchFiles: 'project:search-files',
  editorSessionLoad: 'editor-session:load',
  editorSessionSave: 'editor-session:save'
} as const

/* -------------------------------------------------------------------------- */
/* Settings                                                                    */
/* -------------------------------------------------------------------------- */

export type EditorTheme = 'light' | 'dark'

export interface AppSettings {
  /** Base address of the Ollama server, without a trailing slash. */
  ollamaUrl: string
  /** Name of the selected Ollama model, for example "qwen2.5-coder:7b". */
  selectedModel: string | null
  systemPrompt: string
  temperature: number
  sendOnEnter: boolean
  /** Editor color theme. The editor switches; the rest of the app stays light. */
  editorTheme: EditorTheme
  editorWordWrap: boolean
  editorMinimap: boolean
  editorFontSize: number
  /** Show node_modules, .git, dist, and build in the explorer and quick open. */
  showIgnoredFolders: boolean
}

/* -------------------------------------------------------------------------- */
/* Models                                                                      */
/* -------------------------------------------------------------------------- */

export interface LocalModel {
  /** Full Ollama model name, including its tag. Used as the model ID. */
  name: string
  sizeBytes: number
  parameterSize: string | null
  quantization: string | null
  family: string | null
  modifiedAt: string | null
}

export interface ModelCatalogStatus {
  online: boolean
  providerLabel: string
  baseUrl: string
  version: string | null
  models: LocalModel[]
  /** User-facing reason when the provider is offline. */
  error: string | null
}

/* -------------------------------------------------------------------------- */
/* Chat                                                                        */
/* -------------------------------------------------------------------------- */

export type ChatRole = 'user' | 'assistant'

export interface ChatTurn {
  role: ChatRole
  content: string
}

export interface ChatStreamRequest {
  requestId: string
  model: string
  messages: ChatTurn[]
}

export type ChatStreamEvent =
  | { requestId: string; type: 'delta'; content: string }
  | { requestId: string; type: 'done'; reason: 'complete' | 'stopped' }
  | { requestId: string; type: 'error'; message: string }

/* -------------------------------------------------------------------------- */
/* Workspace                                                                   */
/* -------------------------------------------------------------------------- */

export type MessageStatus = 'streaming' | 'done' | 'stopped' | 'error'

export interface ChatMessage {
  id: string
  role: ChatRole
  content: string
  createdAt: number
  /** The model that wrote an assistant message. Null for user messages. */
  model: string | null
  status: MessageStatus
  error: string | null
}

export interface ChatThread {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messages: ChatMessage[]
}

export interface WorkspaceState {
  activeThreadId: string | null
  threads: ChatThread[]
}

/* -------------------------------------------------------------------------- */
/* Project files                                                               */
/* -------------------------------------------------------------------------- */

export type ProjectEntryKind = 'file' | 'directory'

export interface ProjectEntry {
  name: string
  kind: ProjectEntryKind
}

export interface OpenedProject {
  /** Absolute folder path on this computer. */
  path: string
  /** The last part of the path. Shown in the explorer header. */
  name: string
}

export interface OpenedFile {
  /** Relative path inside the open folder, with `/` separators. */
  path: string
  content: string
  /** Size of the file on disk, in bytes. */
  size: number
}

export interface SavedFile {
  path: string
  size: number
}

export interface FileSearchResult {
  files: string[]
  /** True when the folder holds more files than the search limit. */
  truncated: boolean
}

/* -------------------------------------------------------------------------- */
/* Editor                                                                      */
/* -------------------------------------------------------------------------- */

export interface EditorTab {
  /** Relative path inside the open folder, with `/` separators. */
  path: string
  /** Current text in the editor buffer. */
  content: string
  /** Text that was last loaded from or written to disk. */
  savedContent: string
  language: LanguageId
}

export interface EditorSession {
  /** Absolute path of the last opened folder, or null. */
  folderPath: string | null
  /** Relative paths of the tabs that were open, in tab order. */
  openTabs: string[]
  activeTab: string | null
}

/* -------------------------------------------------------------------------- */
/* App                                                                         */
/* -------------------------------------------------------------------------- */

export interface AppInfo {
  name: string
  version: string
  platform: string
  /** Folder that holds settings.json and workspace.json on this device. */
  dataPath: string
}

/**
 * The API exposed on `window.cometflow` by the preload script.
 * The renderer has no direct access to Node, Electron, or the network.
 */
export interface CometflowBridge {
  readonly platform: string
  app: {
    getInfo: () => Promise<AppInfo>
    openExternal: (url: string) => Promise<void>
  }
  clipboard: {
    writeText: (text: string) => Promise<void>
  }
  settings: {
    get: () => Promise<AppSettings>
    save: (settings: AppSettings) => Promise<AppSettings>
  }
  models: {
    detect: () => Promise<ModelCatalogStatus>
  }
  workspace: {
    load: () => Promise<WorkspaceState>
    save: (state: WorkspaceState) => Promise<void>
  }
  chat: {
    start: (request: ChatStreamRequest) => Promise<{ accepted: true }>
    cancel: (requestId: string) => Promise<void>
    /** Subscribe to stream events. Returns an unsubscribe function. */
    onEvent: (listener: (event: ChatStreamEvent) => void) => () => void
  }
  project: {
    /** Shows the folder picker and opens the chosen folder. Null when cancelled. */
    openDialog: () => Promise<OpenedProject | null>
    /** Opens a folder by its absolute path, for example from the last session. */
    open: (path: string) => Promise<OpenedProject>
    close: () => Promise<void>
    /** Lists one folder. `includeIgnored` also returns node_modules, .git, dist, and build. */
    list: (relativePath: string, includeIgnored: boolean) => Promise<ProjectEntry[]>
    readFile: (relativePath: string) => Promise<OpenedFile>
    writeFile: (relativePath: string, content: string) => Promise<SavedFile>
    createFile: (parentDirectory: string, name: string) => Promise<{ path: string }>
    createFolder: (parentDirectory: string, name: string) => Promise<{ path: string }>
    rename: (relativePath: string, newName: string) => Promise<{ path: string }>
    remove: (relativePath: string) => Promise<void>
    searchFiles: (includeIgnored: boolean) => Promise<FileSearchResult>
  }
  editorSession: {
    load: () => Promise<EditorSession>
    save: (session: EditorSession) => Promise<void>
  }
}
