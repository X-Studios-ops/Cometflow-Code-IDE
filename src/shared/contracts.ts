import type { ExtensionRecord } from './extensions'
import type { ApplyPreview } from './code-apply'
import type { AgentEvent, AgentRunRequest, AgentApplyRequest, AgentApplyResult, AgentBackupManifest } from './agent'
import type { CodebaseIndex } from './codebase'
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
import type { PermissionApprovalRequest } from './permission-gate'
import type { McpCallToolRequest, McpServerStatus, McpToolCallResult } from './mcp'
import type { ApiHttpRequest, ApiHttpResponse, ApiWsEvent } from './api-client'

export const IPC = {
  appInfo: 'app:info',
  appOpenExternal: 'app:open-external',
  appGetLogPath: 'app:get-log-path',
  appOpenLogFile: 'app:open-log-file',
  appLogError: 'app:log-error',
  appCheckForUpdates: 'app:check-for-updates',
  apiClientHttp: 'api-client:http',
  apiClientWsConnect: 'api-client:ws-connect',
  apiClientWsSend: 'api-client:ws-send',
  apiClientWsClose: 'api-client:ws-close',
  apiClientWsEvent: 'api-client:ws-event',
  apiKeysGet: 'api-keys:get',
  apiKeysSave: 'api-keys:save',
  apiKeysRemove: 'api-keys:remove',
  apiKeysVerify: 'api-keys:verify',
  cloudModelsList: 'cloud-models:list',
  autocompleteComplete: 'autocomplete:complete',
  autocompleteCancel: 'autocomplete:cancel',
  aiCodingRun: 'ai-coding:run',
  aiCodingCancel: 'ai-coding:cancel',
  aiCodingEvent: 'ai-coding:event',
  agentRun: 'agent:run',
  agentCancel: 'agent:cancel',
  agentPause: 'agent:pause',
  agentResume: 'agent:resume',
  agentApply: 'agent:apply',
  agentUndo: 'agent:undo',
  agentCheckpoints: 'agent:checkpoints',
  agentRestoreCheckpoint: 'agent:restore-checkpoint',
  agentRecovery: 'agent:recovery',
  agentEvent: 'agent:event',
  agentPermission: 'agent:permission',
  agentPermissionResponse: 'agent:permission-response',
  mcpList: 'mcp:list',
  mcpRefresh: 'mcp:refresh',
  mcpCallTool: 'mcp:call-tool',
  codebaseIndexStart: 'codebase:index-start',
  codebaseIndexCancel: 'codebase:index-cancel',
  codebaseIndexStatus: 'codebase:index-status',
  codebaseIndexClear: 'codebase:index-clear',
  codebaseIndexSearch: 'codebase:index-search',
  codebaseIndexGet: 'codebase:index-get',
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
  githubApiListPulls: 'github-api:list-pulls',
  githubApiGetPull: 'github-api:get-pull',
  githubApiListPullFiles: 'github-api:list-pull-files',
  githubApiListPullComments: 'github-api:list-pull-comments',
  githubApiCreatePull: 'github-api:create-pull',
  githubApiCreateReviewComment: 'github-api:create-review-comment',
  githubApiSubmitReview: 'github-api:submit-review',
  githubApiListIssues: 'github-api:list-issues',
  githubApiGetIssue: 'github-api:get-issue',
  githubApiCreateIssue: 'github-api:create-issue',
  githubApiUpdateIssue: 'github-api:update-issue',
  githubApiListRuns: 'github-api:list-runs',
  githubApiGetRun: 'github-api:get-run',
  githubApiListJobs: 'github-api:list-jobs',
  githubApiGetJobLog: 'github-api:get-job-log',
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
  gitStashPush: 'git:stash-push',
  gitStashList: 'git:stash-list',
  gitStashPop: 'git:stash-pop',
  gitStashDrop: 'git:stash-drop',
  gitCherryPick: 'git:cherry-pick',
  gitBranchCompare: 'git:branch-compare',
  gitConflictVersions: 'git:conflict-versions',
  gitResolveConflict: 'git:resolve-conflict',
  gitContinueMerge: 'git:continue-merge',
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
  packagesEvent: 'packages:event',
  formatDocument: 'format:document',
  lspStatus: 'lsp:status',
  lspDiagnostics: 'lsp:diagnostics',
  lspStart: 'lsp:start',
  lspStop: 'lsp:stop',
  lspRequest: 'lsp:request',
  lspNotify: 'lsp:notify',
  eslintLintFile: 'eslint:lintFile',
  eslintLintProject: 'eslint:lintProject',
  debugStart: 'debug:start',
  debugPause: 'debug:pause',
  debugContinue: 'debug:continue',
  debugStepOver: 'debug:step-over',
  debugStepInto: 'debug:step-into',
  debugStepOut: 'debug:step-out',
  debugStop: 'debug:stop',
  debugSetBreakpoints: 'debug:set-breakpoints',
  debugEvaluate: 'debug:evaluate',
  debugEvent: 'debug:event',
  testDiscover: 'test:discover',
  testRunAll: 'test:run-all',
  testRunFile: 'test:run-file',
  testRunOne: 'test:run-one',
  testCoverage: 'test:coverage',
  testEvent: 'test:event',
  extensionsList: 'extensions:list',
  extensionsSetEnabled: 'extensions:set-enabled',
  extensionsReload: 'extensions:reload',
  extensionsOpenFolder: 'extensions:open-folder',
  extensionsRunCommand: 'extensions:run-command',
  deployGet: 'deploy:get',
  deploySave: 'deploy:save',
  deployRemove: 'deploy:remove',
  deployVerify: 'deploy:verify',
  deployRun: 'deploy:run',
  deployEvent: 'deploy:event',
  previewStart: 'preview:start',
  previewStop: 'preview:stop',
  previewEvent: 'preview:event',
  previewScreenshot: 'preview:screenshot',
  hardwareDetect: 'hardware:detect',
  toolsDetect: 'tools:detect',
  securityScan: 'security:scan',
  securityAudit: 'security:audit',
  securityLicenses: 'security:licenses',
  processMetrics: 'process:metrics',
  checkpointList: 'checkpoint:list',
  checkpointCreate: 'checkpoint:create',
  checkpointRestore: 'checkpoint:restore',
  checkpointRead: 'checkpoint:read',
  sqliteOpen: 'sqlite:open',
  sqliteTables: 'sqlite:tables',
  sqliteSchema: 'sqlite:schema',
  sqliteQuery: 'sqlite:query'
} as const

export type EditorTheme = 'light' | 'dark'
export type AppTheme = 'light' | 'dark' | 'system'

export type DeployProvider = 'vercel' | 'cloudflare'
export type DeployTokenStatus = 'not_set' | 'saved' | 'valid' | 'invalid'

export interface DeployTokenView {
  provider: DeployProvider
  status: DeployTokenStatus
  masked: string | null
  verified: boolean
}

export type DeployState = 'preparing' | 'uploading' | 'building' | 'ready' | 'failed'

export interface DeployRequest {
  provider: DeployProvider
  folderPath: string | null
  projectName: string
}

export interface DeployProgressEvent {
  jobId: string
  provider: DeployProvider
  state: DeployState
  message: string
  url: string | null
}

export interface DeployResult {
  ok: boolean
  provider: DeployProvider
  state: DeployState
  message: string
  url: string | null
}

export type AICodingTaskType =
  | 'explain'
  | 'fix'
  | 'refactor'
  | 'generate-from-comment'
  | 'generate-docs'
  | 'suggest-imports'
  | 'explain-diagnostic'

export interface AICodingRequest {
  requestId: string
  task: AICodingTaskType
  model: string
  filePath: string | null
  selection: string
  diagnostic: string | null
  context: string | null
}

export type AICodingEvent =
  | { requestId: string; type: 'delta'; content: string }
  | { requestId: string; type: 'done'; reason: 'complete' | 'stopped' }
  | { requestId: string; type: 'error'; message: string }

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
  ollamaUrl: string
  lowMemoryMode: boolean
  reducedMotion: boolean
  activityBarOrder: string[]
  activityBarHidden: string[]
  routing: { chat?: string; autocomplete?: string; explain?: string; agent?: string; review?: string; fallback?: Record<string, string>; localFirst?: boolean }
  selectedModel: string | null
  systemPrompt: string
  temperature: number
  sendOnEnter: boolean
  editorTheme: EditorTheme
  appTheme: AppTheme
  editorTabSize: number
  terminalShell: string | null
  gitAuthorName: string
  gitAuthorEmail: string
  editorWordWrap: boolean
  editorMinimap: boolean
  editorFontSize: number
  showIgnoredFolders: boolean
  autocompleteEnabled: boolean
  autocompleteModel: string | null
  autocompleteMaxChars: number
  formatOnSave: boolean
  aiAutoContext: boolean
  chatCompression: boolean
  agentRetryLimit: number
  agentVerificationCommand: string | null
  permissionPolicies: {
    'terminal-command': 'allow' | 'ask' | 'deny'
    'file-edit': 'allow' | 'ask' | 'deny'
    'network-request': 'allow' | 'ask' | 'deny'
    'dependency-install': 'allow' | 'ask' | 'deny'
    deploy: 'allow' | 'ask' | 'deny'
    destructive: 'allow' | 'ask' | 'deny'
    'mcp-tool': 'allow' | 'ask' | 'deny'
  }
  agentPermissions: {
    fileModification: boolean
    terminalCommand: boolean
    networkRequest: boolean
    dependencyInstall: boolean
    deploy: boolean
    destructiveAlwaysAsk: boolean
  }
  customKeybindings: { command: string; key: string }[]
  snippets: { prefix: string; name: string; body: string }[]
  apiHistory: { method: string; url: string; status: string; time: number; timestamp: number }[]
  apiSecrets: Record<string, string>
  githubClientId: string | null
}

export interface LocalModel {
  name: string
  sizeBytes: number
  parameterSize: string | null
  quantization: string | null
  family: string | null
  modifiedAt: string | null
}

export interface ModelCatalogStatus {
  online: boolean
  cliAvailable: boolean
  providerLabel: string
  baseUrl: string
  version: string | null
  models: LocalModel[]
  totalRamBytes: number
  error: string | null
}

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

export type MessageStatus = 'streaming' | 'done' | 'stopped' | 'error'

export interface ChatMessage {
  id: string
  role: ChatRole
  content: string
  createdAt: number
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
  agentMode?: 'ask' | 'plan' | 'agent' | 'review'
}

export type ProjectEntryKind = 'file' | 'directory'

export interface ProjectEntry {
  name: string
  kind: ProjectEntryKind
}

export interface OpenedProject {
  path: string
  name: string
}

export interface OpenedFile {
  path: string
  content: string
  size: number
}

export interface SavedFile {
  path: string
  size: number
}

export interface FileSearchResult {
  files: string[]
  truncated: boolean
}

export interface EditorTab {
  path: string
  content: string
  savedContent: string
  language: LanguageId
  pinned?: boolean
}

export interface PreviewTarget {
  url: string
  target?: string
  path?: string
  external: boolean
  kind?: 'external' | 'command'
  source?: 'external' | 'command'
  fromCommand?: boolean
  command?: string | null
}

export interface EditorSession {
  folderPath: string | null
  openTabs: string[]
  activeTab: string | null
  cursors?: Record<string, { line: number; column: number }>
  groups?: { id: string; openTabs: string[]; activeTab: string | null }[]
  previewTarget?: PreviewTarget | null
}

export interface GitHubUser {
  login: string
  name: string | null
  avatarDataUrl: string | null
  htmlUrl: string
}

export interface GitHubAuthStatus {
  configured: boolean
  configSource: GitHubClientSource | null
  signedIn: boolean
  user: GitHubUser | null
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
  intervalSeconds: number | null
  user: GitHubUser | null
}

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
  path: string
  originalPath: string | null
  kind: GitChangeKind
  staged: boolean
  code: string
}

export interface GitHubRepoRef {
  owner: string
  repo: string
  webUrl: string
}

export interface GitRepositoryInfo {
  root: string
  name: string
  branch: string | null
  detached: boolean
  unborn: boolean
  headShort: string | null
  upstream: string | null
  ahead: number
  behind: number
  remoteName: string | null
  remoteUrl: string | null
  github: GitHubRepoRef | null
}

export interface GitBranch {
  name: string
  fullName: string
  remote: boolean
  current: boolean
  upstream: string | null
  ahead: number
  behind: number
  gone: boolean
  commit: string
  subject: string
}

export interface GitCommitFile {
  path: string
  originalPath: string | null
  status: string
}

export interface GitCommit {
  hash: string
  shortHash: string
  author: string
  email: string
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
  repo: GitRepositoryInfo | null
  changes: GitChange[]
  branches: GitBranch[]
  history: GitCommit[]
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
  conflicts: string[]
  failure: GitFailureKind | null
}

export interface GitCloneProgress {
  percent: number | null
  phase: string
}

export interface GitCloneResult {
  ok: boolean
  path: string | null
  message: string
}

export interface AppInfo {
  name: string
  version: string
  platform: string
  dataPath: string
}

export interface UpdateCheckResult {
  currentVersion: string
  latestVersion: string | null
  releaseUrl: string | null
  hasUpdate: boolean
  message: string
}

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
  autocomplete: {
    complete: (request: {
      requestId: string
      model: string
      prefix: string
      suffix: string
      language: string | null
      maxChars: number
    }) => Promise<{ suggestion: string }>
    cancel: (requestId: string) => Promise<void>
  }
  aiCoding: {
    run: (request: AICodingRequest) => Promise<{ accepted: true }>
    cancel: (requestId: string) => Promise<void>
    onEvent: (listener: (event: AICodingEvent) => void) => () => void
  }
  agent: {
    run: (request: AgentRunRequest) => Promise<{ accepted: true }>
    cancel: (requestId: string) => Promise<void>
    pause: (requestId: string) => Promise<void>
    resume: (requestId: string) => Promise<void>
    apply: (request: AgentApplyRequest) => Promise<AgentApplyResult>
    undo: () => Promise<void>
    checkpoints: () => Promise<AgentBackupManifest[]>
    restoreCheckpoint: (id: string) => Promise<void>
    recovery: () => Promise<{ checkpointId: string | null; summary: string } | null>
    onEvent: (listener: (event: AgentEvent) => void) => () => void
    onPermissionRequest: (listener: (request: PermissionApprovalRequest) => void) => () => void
    respondPermission: (id: string, allow: boolean) => Promise<void>
  }
  mcp: {
    list: () => Promise<McpServerStatus[]>
    refresh: () => Promise<McpServerStatus[]>
    callTool: (request: McpCallToolRequest) => Promise<McpToolCallResult>
  }
  codebase: {
    start: () => Promise<{ accepted: true }>
    cancel: () => Promise<void>
    status: () => Promise<{ indexed: number; total: number; ready: boolean }>
    clear: () => Promise<void>
    search: (question: string) => Promise<string[]>
    get: () => Promise<CodebaseIndex | null>
  }
  models: {
    detect: () => Promise<ModelCatalogStatus>
    pull: (model: string) => Promise<{ jobId: string }>
    cancelPull: (jobId: string) => Promise<void>
    delete: (model: string) => Promise<void>
    onPullEvent: (listener: (event: ModelPullEvent) => void) => () => void
  }
  workspace: {
    load: () => Promise<WorkspaceState>
    save: (state: WorkspaceState) => Promise<void>
  }
  chat: {
    start: (request: ChatStreamRequest) => Promise<{ accepted: true }>
    cancel: (requestId: string) => Promise<void>
    onEvent: (listener: (event: ChatStreamEvent) => void) => () => void
  }
  project: {
    openDialog: () => Promise<OpenedProject | null>
    open: (path: string) => Promise<OpenedProject>
    close: () => Promise<void>
    list: (relativePath: string, includeIgnored: boolean) => Promise<ProjectEntry[]>
    readFile: (relativePath: string) => Promise<OpenedFile>
    writeFile: (relativePath: string, content: string) => Promise<SavedFile>
    createFile: (parentDirectory: string, name: string) => Promise<{ path: string }>
    createFolder: (parentDirectory: string, name: string) => Promise<{ path: string }>
    rename: (relativePath: string, newName: string) => Promise<{ path: string }>
    remove: (relativePath: string) => Promise<void>
    searchFiles: (includeIgnored: boolean) => Promise<FileSearchResult>
    previewWrite: (relativePath: string, content: string) => Promise<ApplyPreview>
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
    stashPush: (message?: string) => Promise<GitOperationResult>
    stashList: () => Promise<string[]>
    stashPop: (index?: number) => Promise<GitOperationResult>
    stashDrop: (index?: number) => Promise<GitOperationResult>
    cherryPick: (hash: string) => Promise<GitOperationResult>
    branchCompare: (base: string, target: string) => Promise<{ ahead: number; behind: number; aheadCommits: GitCommit[]; behindCommits: GitCommit[] }>
    conflictVersions: (path: string) => Promise<{ base: string; ours: string; theirs: string; result: string }>
    resolveConflict: (path: string, content: string) => Promise<GitOperationResult>
    continueMerge: () => Promise<GitOperationResult>
    createBranch: (name: string) => Promise<GitOperationResult>
    switchBranch: (name: string) => Promise<GitOperationResult>
    init: () => Promise<GitOperationResult>
    setRemote: (url: string) => Promise<GitOperationResult>
    chooseCloneTarget: () => Promise<string | null>
    clone: (url: string, parentDirectory: string) => Promise<GitCloneResult>
    onCloneProgress: (listener: (progress: GitCloneProgress) => void) => () => void
  }
  githubApi: {
    listPulls: (owner: string, repo: string, state?: string) => Promise<unknown[]>
    getPull: (owner: string, repo: string, number: number) => Promise<unknown>
    listPullFiles: (owner: string, repo: string, number: number) => Promise<unknown[]>
    listPullComments: (owner: string, repo: string, number: number) => Promise<unknown[]>
    createPull: (owner: string, repo: string, input: unknown) => Promise<unknown>
    createReviewComment: (owner: string, repo: string, number: number, input: unknown) => Promise<unknown>
    submitReview: (owner: string, repo: string, number: number, event: string, body?: string) => Promise<unknown>
    listIssues: (owner: string, repo: string, filters?: unknown) => Promise<unknown[]>
    getIssue: (owner: string, repo: string, number: number) => Promise<unknown>
    createIssue: (owner: string, repo: string, input: unknown) => Promise<unknown>
    updateIssue: (owner: string, repo: string, number: number, input: unknown) => Promise<unknown>
    listRuns: (owner: string, repo: string, branch?: string) => Promise<unknown[]>
    getRun: (owner: string, repo: string, runId: number) => Promise<unknown>
    listJobs: (owner: string, repo: string, runId: number) => Promise<unknown[]>
    getJobLog: (owner: string, repo: string, jobId: number) => Promise<string>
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
    onEvent: (listener: (event: TerminalEvent) => void) => () => void
  }
  packages: {
    list: () => Promise<PackagesListing>
    run: (request: PackageJobRequest) => Promise<{ jobId: string }>
    onEvent: (listener: (event: PackageJobEvent) => void) => () => void
  }
  format: {
    document: (request: { path: string; language: string; content: string }) => Promise<{ content: string }>
  }
  lsp: {
    start: (request: { language: string; rootPath: string }) => Promise<void>
    stop: (request: { language: string }) => Promise<void>
    request: (request: { language: string; method: string; params: unknown }) => Promise<unknown>
    notify: (request: { language: string; method: string; params: unknown }) => Promise<void>
    onStatus: (listener: (event: { language: string; status: string; message?: string }) => void) => () => void
    onDiagnostics: (listener: (event: { uri: string; diagnostics: unknown[] }) => void) => () => void
  }
  eslint: {
    lintFile: (request: { cwd: string; filePath: string }) => Promise<unknown[]>
    lintProject: (request: { cwd: string }) => Promise<unknown[]>
  }
  debug: {
    start: (request: { language: string; program?: string | null; args?: string[]; cwd?: string | null }) => Promise<{ ok: boolean }>
    pause: () => Promise<{ ok: boolean }>
    continue: () => Promise<{ ok: boolean }>
    stepOver: () => Promise<{ ok: boolean }>
    stepInto: () => Promise<{ ok: boolean }>
    stepOut: () => Promise<{ ok: boolean }>
    stop: () => Promise<{ ok: boolean }>
    setBreakpoints: (path: string, lines: number[]) => Promise<{ ok: boolean }>
    evaluate: (expression: string, frameId?: string) => Promise<{ result: string }>
    onEvent: (listener: (event: unknown) => void) => () => void
  }
  hardware: {
    detect: () => Promise<{ totalRamBytes: number | null; freeRamBytes: number | null; freeDiskBytes: number | null; cpuName: string | null; cpuCores: number | null; gpuName: string | null; vramBytes: number | null }>
  }
  tools: {
    detect: () => Promise<{ name: string; available: boolean; version: string | null; installHint: string }[]>
  }
  security: {
    scan: (root: string) => Promise<{ file: string; line: number; kind: string; preview: string }[]>
    audit: (root: string) => Promise<{ command: string; output: string }>
    licenses: (root: string) => Promise<{ name: string; version: string; license: string }[]>
  }
  process: {
    metrics: () => Promise<{ ramBytes: number; cpuPercent: number }>
  }
  timeMachine: {
    list: (workspace: string) => Promise<{ id: string; timestamp: number; label: string; files: string[]; sizeBytes: number }[]>
    create: (workspace: string, label: string, files: string[]) => Promise<{ id: string; timestamp: number; label: string; files: string[]; sizeBytes: number }>
    restore: (workspace: string, checkpointId: string, files: string[]) => Promise<string[]>
    read: (workspace: string, checkpointId: string, file: string) => Promise<string>
  }
  sqlite: {
    open: (path: string) => Promise<{ ok: boolean; message?: string }>
    tables: () => Promise<{ tables: string[] }>
    schema: (table: string) => Promise<{ sql: string }>
    query: (statement: string) => Promise<{ kind: 'read' | 'write'; rows?: unknown[]; changes?: number; message?: string }>
  }
  preview: {
    start: (command: string, cwd?: string) => Promise<{ ok: boolean }>
    stop: () => Promise<{ ok: boolean }>
    screenshot: (base64: string, cwd?: string) => Promise<{ path: string }>
    onEvent: (listener: (event: unknown) => void) => () => void
  }
  testing: {
    discover: () => Promise<{ framework: string | null; files: string[]; tests: { id: string; framework: string; file: string; name: string }[] }>
    runAll: () => Promise<{ ok: boolean; output: string; results: { name: string; file: string | null; status: string; durationMs: number | null }[] }>
    runFile: (path: string) => Promise<{ ok: boolean; output: string; results: { name: string; file: string | null; status: string; durationMs: number | null }[] }>
    runOne: (name: string) => Promise<{ ok: boolean; output: string; results: { name: string; file: string | null; status: string; durationMs: number | null }[] }>
    coverage: () => Promise<{ ok: boolean; output: string; summary: { files: number; coveredLinesPercent: number } | null }>
  }
  extensions: {
    list: () => Promise<ExtensionRecord[]>
    setEnabled: (id: string, enabled: boolean) => Promise<ExtensionRecord | null>
    reload: () => Promise<ExtensionRecord[]>
    openFolder: () => Promise<void>
    runCommand: (commandId: string) => Promise<void>
    getCommands: () => Promise<{ extensionId: string; id: string; title: string; keybinding?: string }[]>
  }
  deploy: {
    get: () => Promise<DeployTokenView[]>
    save: (provider: DeployProvider, token: string) => Promise<DeployTokenView>
    remove: (provider: DeployProvider) => Promise<DeployTokenView>
    verify: (provider: DeployProvider) => Promise<DeployTokenView>
    run: (request: DeployRequest) => Promise<{ jobId: string }>
    onEvent: (listener: (event: DeployProgressEvent) => void) => () => void
  }
  apiClient: {
    http: (request: ApiHttpRequest) => Promise<ApiHttpResponse>
    wsConnect: (url: string) => Promise<{ socketId: string }>
    wsSend: (socketId: string, data: string) => Promise<void>
    wsClose: (socketId: string) => Promise<void>
    onWsEvent: (listener: (event: ApiWsEvent) => void) => () => void
  }
}
