import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type AICodingEvent, type ChatStreamEvent, type CometflowBridge, type DeployProgressEvent, type GitCloneProgress, type ModelPullEvent } from '@shared/contracts'
import type { AgentEvent, AgentRunRequest, AgentApplyRequest } from '@shared/agent'
import type { PermissionApprovalRequest } from '@shared/permission-gate'
import type { McpCallToolRequest } from '@shared/mcp'
import type { PackageJobEvent } from '@shared/packages'
import type { TerminalEvent } from '@shared/terminal'
import type { ApiWsEvent } from '@shared/api-client'

const bridge: CometflowBridge = {
  platform: process.platform,
  app: {
    getInfo: () => ipcRenderer.invoke(IPC.appInfo),
    openExternal: (url) => ipcRenderer.invoke(IPC.appOpenExternal, url),
    getLogPath: () => ipcRenderer.invoke(IPC.appGetLogPath),
    openLogFile: () => ipcRenderer.invoke(IPC.appOpenLogFile),
    logError: (message) => ipcRenderer.invoke(IPC.appLogError, message),
    checkForUpdates: () => ipcRenderer.invoke(IPC.appCheckForUpdates)
  },
  clipboard: {
    writeText: (text) => ipcRenderer.invoke(IPC.clipboardWriteText, text)
  },
  apiClient: {
    http: (request) => ipcRenderer.invoke(IPC.apiClientHttp, request),
    wsConnect: (url) => ipcRenderer.invoke(IPC.apiClientWsConnect, url),
    wsSend: (socketId, data) => ipcRenderer.invoke(IPC.apiClientWsSend, socketId, data),
    wsClose: (socketId) => ipcRenderer.invoke(IPC.apiClientWsClose, socketId),
    onWsEvent: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: ApiWsEvent): void => {
        listener(payload)
      }
      ipcRenderer.on(IPC.apiClientWsEvent, handler)
      return () => {
        ipcRenderer.removeListener(IPC.apiClientWsEvent, handler)
      }
    }
  },
  settings: {
    get: () => ipcRenderer.invoke(IPC.settingsGet),
    save: (settings) => ipcRenderer.invoke(IPC.settingsSave, settings)
  },
  apiKeys: {
    get: () => ipcRenderer.invoke(IPC.apiKeysGet),
    save: (provider, key) => ipcRenderer.invoke(IPC.apiKeysSave, provider, key),
    remove: (provider) => ipcRenderer.invoke(IPC.apiKeysRemove, provider),
    verify: (provider) => ipcRenderer.invoke(IPC.apiKeysVerify, provider)
  },
  cloudModels: {
    list: () => ipcRenderer.invoke(IPC.cloudModelsList)
  },
  autocomplete: {
    complete: (request) => ipcRenderer.invoke(IPC.autocompleteComplete, request),
    cancel: (requestId) => ipcRenderer.invoke(IPC.autocompleteCancel, requestId)
  },
  codebase: {
    start: () => ipcRenderer.invoke(IPC.codebaseIndexStart),
    cancel: () => ipcRenderer.invoke(IPC.codebaseIndexCancel),
    status: () => ipcRenderer.invoke(IPC.codebaseIndexStatus),
    clear: () => ipcRenderer.invoke(IPC.codebaseIndexClear),
    search: (question: string) => ipcRenderer.invoke(IPC.codebaseIndexSearch, question),
    get: () => ipcRenderer.invoke(IPC.codebaseIndexGet)
  },
  agent: {
    run: (request: AgentRunRequest) => ipcRenderer.invoke(IPC.agentRun, request),
    cancel: (requestId: string) => ipcRenderer.invoke(IPC.agentCancel, requestId),
    pause: (requestId: string) => ipcRenderer.invoke(IPC.agentPause, requestId),
    resume: (requestId: string) => ipcRenderer.invoke(IPC.agentResume, requestId),
    apply: (request: AgentApplyRequest) => ipcRenderer.invoke(IPC.agentApply, request),
    undo: () => ipcRenderer.invoke(IPC.agentUndo),
    checkpoints: () => ipcRenderer.invoke(IPC.agentCheckpoints),
    restoreCheckpoint: (id: string) => ipcRenderer.invoke(IPC.agentRestoreCheckpoint, id),
    recovery: () => ipcRenderer.invoke(IPC.agentRecovery),
    onEvent: (listener: (event: AgentEvent) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: AgentEvent): void => {
        listener(payload)
      }
      ipcRenderer.on(IPC.agentEvent, handler)
      return () => {
        ipcRenderer.removeListener(IPC.agentEvent, handler)
      }
    },
    onPermissionRequest: (listener: (request: PermissionApprovalRequest) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: PermissionApprovalRequest): void => {
        listener(payload)
      }
      ipcRenderer.on(IPC.agentPermission, handler)
      return () => {
        ipcRenderer.removeListener(IPC.agentPermission, handler)
      }
    },
    respondPermission: (id: string, allow: boolean) => ipcRenderer.invoke(IPC.agentPermissionResponse, id, allow)
  },
  mcp: {
    list: () => ipcRenderer.invoke(IPC.mcpList),
    refresh: () => ipcRenderer.invoke(IPC.mcpRefresh),
    callTool: (request: McpCallToolRequest) => ipcRenderer.invoke(IPC.mcpCallTool, request)
  },
  models: {
    detect: () => ipcRenderer.invoke(IPC.modelsDetect),
    pull: (model: string) => ipcRenderer.invoke(IPC.modelsPull, model),
    cancelPull: (jobId: string) => ipcRenderer.invoke(IPC.modelsPullCancel, jobId),
    delete: (model: string) => ipcRenderer.invoke(IPC.modelsDelete, model),
    onPullEvent: (listener: (event: ModelPullEvent) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: ModelPullEvent) => listener(payload)
      ipcRenderer.on(IPC.modelsPullEvent, handler)
      return () => ipcRenderer.removeListener(IPC.modelsPullEvent, handler)
    }
  },
  workspace: {
    load: () => ipcRenderer.invoke(IPC.workspaceLoad),
    save: (state) => ipcRenderer.invoke(IPC.workspaceSave, state)
  },
  chat: {
    start: (request) => ipcRenderer.invoke(IPC.chatStart, request),
    cancel: (requestId) => ipcRenderer.invoke(IPC.chatCancel, requestId),
    onEvent: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: ChatStreamEvent): void => {
        listener(payload)
      }
      ipcRenderer.on(IPC.chatEvent, handler)
      return () => {
        ipcRenderer.removeListener(IPC.chatEvent, handler)
      }
    }
  },
  project: {
    openDialog: () => ipcRenderer.invoke(IPC.projectOpenDialog),
    open: (path) => ipcRenderer.invoke(IPC.projectOpen, path),
    close: () => ipcRenderer.invoke(IPC.projectClose),
    list: (relativePath, includeIgnored) =>
      ipcRenderer.invoke(IPC.projectList, relativePath, includeIgnored),
    readFile: (relativePath) => ipcRenderer.invoke(IPC.projectReadFile, relativePath),
    writeFile: (relativePath, content) =>
      ipcRenderer.invoke(IPC.projectWriteFile, relativePath, content),
    createFile: (parentDirectory, name) =>
      ipcRenderer.invoke(IPC.projectCreateFile, parentDirectory, name),
    createFolder: (parentDirectory, name) =>
      ipcRenderer.invoke(IPC.projectCreateFolder, parentDirectory, name),
    rename: (relativePath, newName) => ipcRenderer.invoke(IPC.projectRename, relativePath, newName),
    remove: (relativePath) => ipcRenderer.invoke(IPC.projectDelete, relativePath),
    searchFiles: (includeIgnored) => ipcRenderer.invoke(IPC.projectSearchFiles, includeIgnored),
    previewWrite: (relativePath, content) =>
      ipcRenderer.invoke(IPC.projectPreviewWrite, relativePath, content),
    applyWrite: (relativePath, content) => ipcRenderer.invoke(IPC.projectApplyWrite, relativePath, content)
  },
  editorSession: {
    load: () => ipcRenderer.invoke(IPC.editorSessionLoad),
    save: (session) => ipcRenderer.invoke(IPC.editorSessionSave, session)
  },
  github: {
    status: () => ipcRenderer.invoke(IPC.githubStatus),
    startDevice: () => ipcRenderer.invoke(IPC.githubStartDevice),
    pollDevice: (flowId) => ipcRenderer.invoke(IPC.githubPollDevice, flowId),
    cancelDevice: (flowId) => ipcRenderer.invoke(IPC.githubCancelDevice, flowId),
    signOut: () => ipcRenderer.invoke(IPC.githubSignOut)
  },
  git: {
    snapshot: () => ipcRenderer.invoke(IPC.gitSnapshot),
    history: (limit) => ipcRenderer.invoke(IPC.gitHistory, limit),
    diff: (path, staged) => ipcRenderer.invoke(IPC.gitDiff, path, staged),
    stage: (paths) => ipcRenderer.invoke(IPC.gitStage, paths),
    unstage: (paths) => ipcRenderer.invoke(IPC.gitUnstage, paths),
    stageAll: () => ipcRenderer.invoke(IPC.gitStageAll),
    unstageAll: () => ipcRenderer.invoke(IPC.gitUnstageAll),
    commit: (message) => ipcRenderer.invoke(IPC.gitCommit, message),
    commitAndPush: (message) => ipcRenderer.invoke(IPC.gitCommitAndPush, message),
    push: () => ipcRenderer.invoke(IPC.gitPush),
    pull: () => ipcRenderer.invoke(IPC.gitPull),
    sync: () => ipcRenderer.invoke(IPC.gitSync),
    fetch: () => ipcRenderer.invoke(IPC.gitFetch),
    abortMerge: () => ipcRenderer.invoke(IPC.gitAbortMerge),
    stashPush: (message) => ipcRenderer.invoke(IPC.gitStashPush, message),
    stashList: () => ipcRenderer.invoke(IPC.gitStashList),
    stashPop: (index) => ipcRenderer.invoke(IPC.gitStashPop, index),
    stashDrop: (index) => ipcRenderer.invoke(IPC.gitStashDrop, index),
    cherryPick: (hash) => ipcRenderer.invoke(IPC.gitCherryPick, hash),
    branchCompare: (base, target) => ipcRenderer.invoke(IPC.gitBranchCompare, base, target),
    conflictVersions: (path) => ipcRenderer.invoke(IPC.gitConflictVersions, path),
    resolveConflict: (path, content) => ipcRenderer.invoke(IPC.gitResolveConflict, path, content),
    continueMerge: () => ipcRenderer.invoke(IPC.gitContinueMerge),
    createBranch: (name) => ipcRenderer.invoke(IPC.gitCreateBranch, name),
    switchBranch: (name) => ipcRenderer.invoke(IPC.gitSwitchBranch, name),
    init: () => ipcRenderer.invoke(IPC.gitInit),
    setRemote: (url) => ipcRenderer.invoke(IPC.gitSetRemote, url),
    chooseCloneTarget: () => ipcRenderer.invoke(IPC.gitChooseCloneTarget),
    clone: (url: string, parentDirectory: string) => ipcRenderer.invoke(IPC.gitClone, url, parentDirectory),
    onCloneProgress: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: GitCloneProgress): void => {
        listener(payload)
      }
      ipcRenderer.on(IPC.gitCloneProgress, handler)
      return () => {
        ipcRenderer.removeListener(IPC.gitCloneProgress, handler)
      }
    }
  },
  githubApi: {
    listPulls: (owner: string, repo: string, state?: string) => ipcRenderer.invoke(IPC.githubApiListPulls, owner, repo, state),
    getPull: (owner: string, repo: string, number: number) => ipcRenderer.invoke(IPC.githubApiGetPull, owner, repo, number),
    listPullFiles: (owner: string, repo: string, number: number) => ipcRenderer.invoke(IPC.githubApiListPullFiles, owner, repo, number),
    listPullComments: (owner: string, repo: string, number: number) => ipcRenderer.invoke(IPC.githubApiListPullComments, owner, repo, number),
    createPull: (owner: string, repo: string, input: unknown) => ipcRenderer.invoke(IPC.githubApiCreatePull, owner, repo, input),
    createReviewComment: (owner: string, repo: string, number: number, input: unknown) => ipcRenderer.invoke(IPC.githubApiCreateReviewComment, owner, repo, number, input),
    submitReview: (owner: string, repo: string, number: number, event: string, body?: string) => ipcRenderer.invoke(IPC.githubApiSubmitReview, owner, repo, number, event, body),
    listIssues: (owner: string, repo: string, filters?: unknown) => ipcRenderer.invoke(IPC.githubApiListIssues, owner, repo, filters),
    getIssue: (owner: string, repo: string, number: number) => ipcRenderer.invoke(IPC.githubApiGetIssue, owner, repo, number),
    createIssue: (owner: string, repo: string, input: unknown) => ipcRenderer.invoke(IPC.githubApiCreateIssue, owner, repo, input),
    updateIssue: (owner: string, repo: string, number: number, input: unknown) => ipcRenderer.invoke(IPC.githubApiUpdateIssue, owner, repo, number, input),
    listRuns: (owner: string, repo: string, branch?: string) => ipcRenderer.invoke(IPC.githubApiListRuns, owner, repo, branch),
    getRun: (owner: string, repo: string, runId: number) => ipcRenderer.invoke(IPC.githubApiGetRun, owner, repo, runId),
    listJobs: (owner: string, repo: string, runId: number) => ipcRenderer.invoke(IPC.githubApiListJobs, owner, repo, runId),
    getJobLog: (owner: string, repo: string, jobId: number) => ipcRenderer.invoke(IPC.githubApiGetJobLog, owner, repo, jobId)
  },
  search: {
    project: (request) => ipcRenderer.invoke(IPC.searchProject, request),
    replaceAll: (request) => ipcRenderer.invoke(IPC.searchReplaceAll, request),
    replaceOne: (request) => ipcRenderer.invoke(IPC.searchReplaceOne, request)
  },
  terminal: {
    create: () => ipcRenderer.invoke(IPC.terminalCreate),
    write: (id, data) => ipcRenderer.invoke(IPC.terminalWrite, id, data),
    kill: (id) => ipcRenderer.invoke(IPC.terminalKill, id),
    runCommands: () => ipcRenderer.invoke(IPC.terminalRunCommands),
    onEvent: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: TerminalEvent): void => {
        listener(payload)
      }
      ipcRenderer.on(IPC.terminalEvent, handler)
      return () => {
        ipcRenderer.removeListener(IPC.terminalEvent, handler)
      }
    }
  },
  packages: {
    list: () => ipcRenderer.invoke(IPC.packagesList),
    run: (request) => ipcRenderer.invoke(IPC.packagesRun, request),
    onEvent: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: PackageJobEvent): void => {
        listener(payload)
      }
      ipcRenderer.on(IPC.packagesEvent, handler)
      return () => {
        ipcRenderer.removeListener(IPC.packagesEvent, handler)
      }
    }
  },
  format: {
    document: (request) => ipcRenderer.invoke(IPC.formatDocument, request)
  },
  eslint: {
    lintFile: (request) => ipcRenderer.invoke(IPC.eslintLintFile, request),
    lintProject: (request) => ipcRenderer.invoke(IPC.eslintLintProject, request)
  },
  debug: {
    start: (request) => ipcRenderer.invoke(IPC.debugStart, request),
    pause: () => ipcRenderer.invoke(IPC.debugPause),
    continue: () => ipcRenderer.invoke(IPC.debugContinue),
    stepOver: () => ipcRenderer.invoke(IPC.debugStepOver),
    stepInto: () => ipcRenderer.invoke(IPC.debugStepInto),
    stepOut: () => ipcRenderer.invoke(IPC.debugStepOut),
    stop: () => ipcRenderer.invoke(IPC.debugStop),
    setBreakpoints: (path, lines) => ipcRenderer.invoke(IPC.debugSetBreakpoints, path, lines),
    evaluate: (expression, frameId) => ipcRenderer.invoke(IPC.debugEvaluate, expression, frameId),
    onEvent: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: unknown) => listener(payload)
      ipcRenderer.on(IPC.debugEvent, handler)
      return () => ipcRenderer.removeListener(IPC.debugEvent, handler)
    }
  },
  hardware: {
    detect: () => ipcRenderer.invoke(IPC.hardwareDetect)
  },
  tools: {
    detect: () => ipcRenderer.invoke(IPC.toolsDetect)
  },
  security: {
    scan: (root: string) => ipcRenderer.invoke(IPC.securityScan, root),
    audit: (root: string) => ipcRenderer.invoke(IPC.securityAudit, root),
    licenses: (root: string) => ipcRenderer.invoke(IPC.securityLicenses, root)
  },
  process: {
    metrics: () => ipcRenderer.invoke(IPC.processMetrics)
  },
  timeMachine: {
    list: (workspace) => ipcRenderer.invoke(IPC.checkpointList, workspace),
    create: (workspace, label, files) => ipcRenderer.invoke(IPC.checkpointCreate, workspace, label, files),
    restore: (workspace, checkpointId, files) => ipcRenderer.invoke(IPC.checkpointRestore, workspace, checkpointId, files),
    read: (workspace, checkpointId, file) => ipcRenderer.invoke(IPC.checkpointRead, workspace, checkpointId, file)
  },
  sqlite: {
    open: (path) => ipcRenderer.invoke(IPC.sqliteOpen, path),
    tables: () => ipcRenderer.invoke(IPC.sqliteTables),
    schema: (table) => ipcRenderer.invoke(IPC.sqliteSchema, table),
    query: (statement) => ipcRenderer.invoke(IPC.sqliteQuery, statement)
  },
  preview: {
    start: (command, cwd) => ipcRenderer.invoke(IPC.previewStart, command, cwd),
    stop: () => ipcRenderer.invoke(IPC.previewStop),
    screenshot: (base64, cwd) => ipcRenderer.invoke(IPC.previewScreenshot, base64, cwd),
    onEvent: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: unknown) => listener(payload)
      ipcRenderer.on(IPC.previewEvent, handler)
      return () => ipcRenderer.removeListener(IPC.previewEvent, handler)
    }
  },
  testing: {
    discover: () => ipcRenderer.invoke(IPC.testDiscover),
    runAll: () => ipcRenderer.invoke(IPC.testRunAll),
    runFile: (path) => ipcRenderer.invoke(IPC.testRunFile, path),
    runOne: (name) => ipcRenderer.invoke(IPC.testRunOne, name),
    coverage: () => ipcRenderer.invoke(IPC.testCoverage)
  },
  lsp: {
    start: (request) => ipcRenderer.invoke(IPC.lspStart, request),
    stop: (request) => ipcRenderer.invoke(IPC.lspStop, request),
    request: (request) => ipcRenderer.invoke(IPC.lspRequest, request),
    notify: (request) => ipcRenderer.invoke(IPC.lspNotify, request),
    onStatus: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: unknown): void => listener(payload as { language: string; status: string; message?: string })
      ipcRenderer.on(IPC.lspStatus, handler)
      return () => ipcRenderer.removeListener(IPC.lspStatus, handler)
    },
    onDiagnostics: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: unknown): void => listener(payload as { uri: string; diagnostics: unknown[] })
      ipcRenderer.on(IPC.lspDiagnostics, handler)
      return () => ipcRenderer.removeListener(IPC.lspDiagnostics, handler)
    }
  },
  extensions: {
    list: () => ipcRenderer.invoke(IPC.extensionsList),
    setEnabled: (id: string, enabled: boolean) => ipcRenderer.invoke(IPC.extensionsSetEnabled, id, enabled),
    reload: () => ipcRenderer.invoke(IPC.extensionsReload),
    openFolder: () => ipcRenderer.invoke(IPC.extensionsOpenFolder),
    runCommand: (commandId: string) => ipcRenderer.invoke(IPC.extensionsRunCommand, commandId),
    getCommands: async () => {
      const records = await ipcRenderer.invoke(IPC.extensionsList)
      const commands: { extensionId: string; id: string; title: string; keybinding?: string }[] = []
      for (const record of records ?? []) {
        if (!record.enabled || record.error) continue
        for (const command of record.commands ?? []) {
          commands.push({ extensionId: record.id, id: command.id, title: command.title, keybinding: command.keybinding })
        }
      }
      return commands
    }
  },
  aiCoding: {
    run: (request) => ipcRenderer.invoke(IPC.aiCodingRun, request),
    cancel: (requestId) => ipcRenderer.invoke(IPC.aiCodingCancel, requestId),
    onEvent: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: AICodingEvent) => listener(payload)
      ipcRenderer.on(IPC.aiCodingEvent, handler)
      return () => ipcRenderer.removeListener(IPC.aiCodingEvent, handler)
    }
  },
  deploy: {
    get: () => ipcRenderer.invoke(IPC.deployGet),
    save: (provider, token) => ipcRenderer.invoke(IPC.deploySave, provider, token),
    remove: (provider) => ipcRenderer.invoke(IPC.deployRemove, provider),
    verify: (provider) => ipcRenderer.invoke(IPC.deployVerify, provider),
    run: (request) => ipcRenderer.invoke(IPC.deployRun, request),
    onEvent: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: DeployProgressEvent) => listener(payload)
      ipcRenderer.on(IPC.deployEvent, handler)
      return () => ipcRenderer.removeListener(IPC.deployEvent, handler)
    }
  }
}

contextBridge.exposeInMainWorld('cometflow', bridge)
