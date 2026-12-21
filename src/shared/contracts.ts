import type { ApplyPreview } from './code-apply'
import type { GitHubClientSource } from './github-client'
import type { PackagesListing, PackageJobEvent, PackageJobRequest } from './packages'
import type { LanguageId } from './project'
import type {
  ProjectReplaceOneRequest,
  ProjectReplaceRequest,
  ProjectReplaceResult,
  ProjectSearchRequest,
  ProjectSearchResponse
} from './search'
import type { RunCommand, TerminalCreateResult, TerminalEvent } from './terminal'

/**
 * The contract between the Electron main process, the preload bridge, and
 * the React renderer. Keep this file free of Node and DOM imports so both
 * sides can use it.
 */

/** IPC channel names. Preload is the only place that exposes them as methods. */
export const IPC = {
  appInfo: 'app:info',
  appOpenExternal: 'app:open-external',
  appGetLogPath: 'app:get-log-path',
  appOpenLogFile: 'app:open-log-file',
  appLogError: 'app:log-error',
  appCheckForUpdates: 'app:check-for-updates',
  apiKeysGet: 'api-keys:get',
  apiKeysSave: 'api-keys:save',
  apiKeysRemove: 'api-keys:remove',
  apiKeysVerify: 'api-keys:verify',
  cloudModelsList: 'cloud-models:list',
  clipboardWriteText: 'clipboard:write-text',
  settingsGet: 'settings:get',
  settingsSave: 'settings:save',
  modelsDetect: 'models:detect',
  modelsPull: 'models:pull',
  modelsPullCancel: 'models:pull-cancel',
  modelsDelete: 'models:delete',
  modelsPullEvent: 'models:pull-event',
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
  editorSessionSave: 'editor-session:save',
  githubStatus: 'github:status',
  githubStartDevice: 'github:start-device',
  githubPollDevice: 'github:poll-device',
  githubCancelDevice: 'github:cancel-device',
  githubSignOut: 'github:sign-out',
  gitSnapshot: 'git:snapshot',
  gitHistory: 'git:history',
  gitDiff: 'git:diff',
  gitStage: 'git:stage',
  gitUnstage: 'git:unstage',
  gitStageAll: 'git:stage-all',
  gitUnstageAll: 'git:unstage-all',
  gitCommit: 'git:commit',
  gitCommitAndPush: 'git:commit-and-push',
  gitPush: 'git:push',
  gitPull: 'git:pull',
  gitSync: 'git:sync',
  gitFetch: 'git:fetch',
  gitAbortMerge: 'git:abort-merge',
  gitCreateBranch: 'git:create-branch',
  gitSwitchBranch: 'git:switch-branch',
  gitInit: 'git:init',
  gitSetRemote: 'git:set-remote',
  gitChooseCloneTarget: 'git:choose-clone-target',
  gitClone: 'git:clone',
  gitCloneProgress: 'git:clone-progress',
  projectPreviewWrite: 'project:preview-write',
  projectApplyWrite: 'project:apply-write',
  searchProject: 'search:project',
  searchReplaceAll: 'search:replace-all',
  searchReplaceOne: 'search:replace-one',
  terminalCreate: 'terminal:create',
  terminalWrite: 'terminal:write',
  terminalKill: 'terminal:kill',
  terminalRunCommands: 'terminal:run-commands',
  terminalEvent: 'terminal:event',
  packagesList: 'packages:list',
  packagesRun: 'packages:run',
  packagesEvent: 'packages:event'
} as const

/* -------------------------------------------------------------------------- */
/* Settings                                                                    */
/* -------------------------------------------------------------------------- */

export type EditorTheme = 'light' | 'dark'
export type AppTheme = 'light' | 'dark' | 'system'

export type ApiKeyProvider = 'gemini' | 'openai' | 'anthropic' | 'openrouter'
export type ApiKeyStatus = 'not_set' | 'saved' | 'valid' | 'invalid'

export interface ApiKeyView {
  provider: ApiKeyProvider
  status: ApiKeyStatus
  masked: string | null
  verified: boolean
}

export interface CloudModelOption {
  provider: ApiKeyProvider
  id: string
  label: string
}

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
  /** Application color theme. */
  appTheme: AppTheme
  /** Editor tab size in spaces. */
  editorTabSize: number
  /** Preferred terminal shell command, or null for automatic. */
  terminalShell: string | null
  /** Git author name used for commits. */
  gitAuthorName: string
  /** Git author email used for commits. */
  gitAuthorEmail: string
  editorWordWrap: boolean
  editorMinimap: boolean
  editorFontSize: number
  /** Show node_modules, .git, dist, and build in the explorer and quick open. */
  showIgnoredFolders: boolean
  /**
   * Client ID of the GitHub OAuth app used for device-flow sign-in. A client
   * ID is public, not a secret. Null means not configured in settings.
   */
  githubClientId: string | null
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
  /** True when the `ollama` command exists on PATH. */
  cliAvailable: boolean
  providerLabel: string
  baseUrl: string
  version: string | null
  models: LocalModel[]
  /** Total system RAM in bytes, used for the hardware hint. */
  totalRamBytes: number
  /** User-facing reason when the provider is offline. */
  error: string | null
}

/* -------------------------------------------------------------------------- */
/* Model catalogue and pulls                                                    */
/* -------------------------------------------------------------------------- */

export interface ModelPullProgress {
  status: string
  completed: number | null
  total: number | null
  percent: number | null
}

export type ModelPullEvent =
  | { type: 'progress'; model: string; progress: ModelPullProgress }
  | { type: 'done'; model: string; message: string }
  | { type: 'error'; model: string; message: string }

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
/* GitHub account                                                              */
/* -------------------------------------------------------------------------- */

export interface GitHubUser {
  login: string
  name: string | null
  /** Avatar image as a data URL, so the renderer never loads remote images. */
  avatarDataUrl: string | null
  htmlUrl: string
}

export interface GitHubAuthStatus {
  /** True when a GitHub OAuth client ID is available (env, settings, or the built-in default). */
  configured: boolean
  configSource: GitHubClientSource | null
  signedIn: boolean
  user: GitHubUser | null
  /** False when Electron safeStorage cannot encrypt on this computer. */
  encryptionAvailable: boolean
  deviceFlowUrl: string
}

export interface DeviceFlowStart {
  flowId: string
  userCode: string
  verificationUri: string
  expiresInSeconds: number
  intervalSeconds: number
}

export type DeviceFlowPollState = 'pending' | 'slow_down' | 'complete' | 'expired' | 'denied' | 'error'

export interface DeviceFlowPoll {
  state: DeviceFlowPollState
  message: string | null
  /** New polling interval when GitHub asks the app to slow down. */
  intervalSeconds: number | null
  user: GitHubUser | null
}

/* -------------------------------------------------------------------------- */
/* Git and source control                                                      */
/* -------------------------------------------------------------------------- */

export type GitChangeKind =
  | 'modified'
  | 'added'
  | 'deleted'
  | 'renamed'
  | 'copied'
  | 'untracked'
  | 'conflicted'
  | 'typechanged'
  | 'other'

export interface GitChange {
  /** Path relative to the repository root, with `/` separators. */
  path: string
  originalPath: string | null
  kind: GitChangeKind
  /** True for an index (staged) change, false for a worktree change. */
  staged: boolean
  /** Short status code shown in the UI, for example `M`, `A`, `D`, or `?`. */
  code: string
}

export interface GitHubRepoRef {
  owner: string
  repo: string
  webUrl: string
}

export interface GitRepositoryInfo {
  /** Absolute path of the repository root. */
  root: string
  name: string
  /** Current branch name, or null when HEAD is detached. */
  branch: string | null
  detached: boolean
  /** True when the branch has no commits yet. */
  unborn: boolean
  /** Short hash of HEAD when the branch has commits. */
  headShort: string | null
  upstream: string | null
  ahead: number
  behind: number
  remoteName: string | null
  remoteUrl: string | null
  github: GitHubRepoRef | null
}

export interface GitBranch {
  /** Short name: `main` for a local branch, `origin/main` for a remote one. */
  name: string
  fullName: string
  remote: boolean
  current: boolean
  upstream: string | null
  ahead: number
  behind: number
  /** True when the upstream branch no longer exists on the remote. */
  gone: boolean
  commit: string
  subject: string
}

export interface GitCommitFile {
  path: string
  originalPath: string | null
  /** Single-letter status: `A`, `M`, `D`, `R`, `C`, `T`. */
  status: string
}

export interface GitCommit {
  hash: string
  shortHash: string
  author: string
  email: string
  /** ISO 8601 date of the commit. */
  date: string
  parents: string[]
  subject: string
  files: GitCommitFile[]
}

export type GitFailureKind =
  | 'conflict'
  | 'auth'
  | 'network'
  | 'rejected'
  | 'no-upstream'
  | 'no-remote'
  | 'nothing-to-commit'
  | 'identity'
  | 'dirty-worktree'
  | 'timeout'
  | 'git-missing'
  | 'not-a-repo'
  | 'other'

export interface GitFailure {
  kind: GitFailureKind
  message: string
}

export interface GitSnapshot {
  gitAvailable: boolean
  gitVersion: string | null
  gitDownloadUrl: string
  /** Null when no folder is open, git is missing, or the folder is not a repository. */
  repo: GitRepositoryInfo | null
  changes: GitChange[]
  branches: GitBranch[]
  history: GitCommit[]
  /** True when at least one file has an unresolved merge conflict. */
  conflicted: boolean
}

export interface GitDiffPreview {
  path: string
  staged: boolean
  diff: string
  truncated: boolean
  binary: boolean
}

export interface GitOperationResult {
  ok: boolean
  message: string
  /** Files with unresolved conflicts; empty when there is no conflict. */
  conflicts: string[]
  failure: GitFailureKind | null
}

export interface GitCloneProgress {
  /** 0 to 100, or null while git has not reported a percentage yet. */
  percent: number | null
  phase: string
}

export interface GitCloneResult {
  ok: boolean
  /** Absolute path of the cloned folder when the clone succeeded. */
  path: string | null
  message: string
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

export interface UpdateCheckResult {
  currentVersion: string
  latestVersion: string | null
  releaseUrl: string | null
  hasUpdate: boolean
  message: string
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
    getLogPath: () => Promise<string>
    openLogFile: () => Promise<void>
    logError: (message: string) => Promise<void>
    checkForUpdates: () => Promise<UpdateCheckResult>
  }
  clipboard: {
    writeText: (text: string) => Promise<void>
  }
  settings: {
    get: () => Promise<AppSettings>
    save: (settings: AppSettings) => Promise<AppSettings>
  }
  apiKeys: {
    get: () => Promise<ApiKeyView[]>
    save: (provider: ApiKeyProvider, key: string) => Promise<ApiKeyView>
    remove: (provider: ApiKeyProvider) => Promise<ApiKeyView>
    verify: (provider: ApiKeyProvider) => Promise<ApiKeyView>
  }
  cloudModels: {
    list: () => Promise<CloudModelOption[]>
  }
  models: {
    detect: () => Promise<ModelCatalogStatus>
    pull: (model: string) => Promise<{ jobId: string }>
    cancelPull: (jobId: string) => Promise<void>
    delete: (model: string) => Promise<void>
    /** Subscribe to model pull progress. Returns an unsubscribe function. */
    onPullEvent: (listener: (event: ModelPullEvent) => void) => () => void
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
    /** Builds a diff preview for AI code without writing anything. */
    previewWrite: (relativePath: string, content: string) => Promise<ApplyPreview>
    /** Writes AI code to an existing file or creates a new file inside the open folder. */
    applyWrite: (relativePath: string, content: string) => Promise<SavedFile>
  }
  editorSession: {
    load: () => Promise<EditorSession>
    save: (session: EditorSession) => Promise<void>
  }
  github: {
    status: () => Promise<GitHubAuthStatus>
    startDevice: () => Promise<DeviceFlowStart>
    pollDevice: (flowId: string) => Promise<DeviceFlowPoll>
    cancelDevice: (flowId: string) => Promise<void>
    signOut: () => Promise<GitHubAuthStatus>
  }
  git: {
    snapshot: () => Promise<GitSnapshot>
    history: (limit: number) => Promise<GitCommit[]>
    diff: (path: string, staged: boolean) => Promise<GitDiffPreview>
    stage: (paths: string[]) => Promise<GitSnapshot>
    unstage: (paths: string[]) => Promise<GitSnapshot>
    stageAll: () => Promise<GitSnapshot>
    unstageAll: () => Promise<GitSnapshot>
    commit: (message: string) => Promise<GitOperationResult>
    commitAndPush: (message: string) => Promise<GitOperationResult>
    push: () => Promise<GitOperationResult>
    pull: () => Promise<GitOperationResult>
    sync: () => Promise<GitOperationResult>
    fetch: () => Promise<GitOperationResult>
    abortMerge: () => Promise<GitOperationResult>
    createBranch: (name: string) => Promise<GitOperationResult>
    switchBranch: (name: string) => Promise<GitOperationResult>
    init: () => Promise<GitOperationResult>
    setRemote: (url: string) => Promise<GitOperationResult>
    chooseCloneTarget: () => Promise<string | null>
    clone: (url: string, parentDirectory: string) => Promise<GitCloneResult>
    /** Subscribe to clone progress. Returns an unsubscribe function. */
    onCloneProgress: (listener: (progress: GitCloneProgress) => void) => () => void
  }
  search: {
    project: (request: ProjectSearchRequest) => Promise<ProjectSearchResponse>
    replaceAll: (request: ProjectReplaceRequest) => Promise<ProjectReplaceResult>
    replaceOne: (request: ProjectReplaceOneRequest) => Promise<ProjectReplaceResult>
  }
  terminal: {
    create: () => Promise<TerminalCreateResult>
    write: (id: string, data: string) => Promise<boolean>
    kill: (id: string) => Promise<void>
    runCommands: () => Promise<RunCommand[]>
    /** Subscribe to terminal output and exit events. Returns an unsubscribe function. */
    onEvent: (listener: (event: TerminalEvent) => void) => () => void
  }
  packages: {
    list: () => Promise<PackagesListing>
    run: (request: PackageJobRequest) => Promise<{ jobId: string }>
    /** Subscribe to package job progress. Returns an unsubscribe function. */
    onEvent: (listener: (event: PackageJobEvent) => void) => () => void
  }
}
