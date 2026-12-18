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
  chatEvent: 'chat:event'
} as const

/* -------------------------------------------------------------------------- */
/* Settings                                                                    */
/* -------------------------------------------------------------------------- */

export interface AppSettings {
  /** Base address of the Ollama server, without a trailing slash. */
  ollamaUrl: string
  /** Name of the selected Ollama model, for example "qwen2.5-coder:7b". */
  selectedModel: string | null
  systemPrompt: string
  temperature: number
  sendOnEnter: boolean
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
}
