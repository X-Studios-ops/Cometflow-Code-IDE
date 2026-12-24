import { app, BrowserWindow, clipboard, dialog, ipcMain, shell, type WebContents } from 'electron'
import path from 'node:path'
import { isContainedPath } from '../security/path-containment'
import { IPC, type AICodingRequest, type ChatStreamRequest, type ChatTurn, type DeployProvider, type ModelPullEvent } from '@shared/contracts'
import { buildAICodingPrompt } from '@shared/ai-coding'
import { userMessageFromError } from '@shared/errors'
import { MAX_COMMIT_MESSAGE_LENGTH } from '@shared/git'
import type { PackageAction, PackageEcosystem, PackageJobRequest } from '@shared/packages'
import { MAX_SAVE_LENGTH } from '@shared/project'
import {
  MAX_GLOB_LENGTH,
  MAX_GLOB_PATTERNS,
  MAX_REPLACEMENT_LENGTH,
  MAX_SEARCH_QUERY_LENGTH,
  parseGlobPatterns,
  type ProjectReplaceOneRequest,
  type ProjectReplaceRequest,
  type ProjectSearchRequest
} from '@shared/search'
import { MAX_TERMINAL_INPUT } from '@shared/terminal'
import { openExternalSafe } from '../app-shell/external-links'
import type { ProjectFiles } from '../files/file-service'
import type { GitService } from '../git/git-service'
import type { GitHubAuthService } from '../github/github-auth'
import type { ChatContext, ModelManager } from '../model-manager/model-manager'
import type { ProviderMessage } from '../ai-providers/provider'
import type { PackageService } from '../packages/package-service'
import type { SearchService } from '../search/search-service'
import type { EditorSessionStore } from '../session/editor-session-store'
import type { SettingsStore } from '../settings/settings-store'
import type { ApiKeyStore } from '../ai-keys/api-key-store'
import type { DeployTokenStore } from '../deploy/deploy-token-store'
import type { DeployService } from '../deploy/deploy-service'
import { requestOllamaCompletion } from '../ai-providers/ollama-autocomplete'
import { cleanAutocompleteSuggestion, DEFAULT_AUTOCOMPLETE_MAX_CHARS } from '@shared/autocomplete'
import type { ApiKeyProvider } from '@shared/contracts'
import type { TerminalService } from '../terminal/terminal-service'
import type { AgentService } from '../agent/agent-service'
import type { CodebaseIndexService } from '../codebase/codebase-service'
import { rankFilesForQuestion } from '@shared/codebase'
import type { DebugService } from '../debug/debug-service'
import type { TestService } from '../testing/test-service'
import type { FormatService } from '../format/format-service'
import type { EslintService } from '../lint/eslint-service'
import type { LspManager } from '../lsp/lsp-manager'
import type { AgentPlan, AgentEvent } from '@shared/agent'
import type { AppLogger } from '../logging/logger'
import type { ExtensionManager } from '../extensions/extension-manager'
import type { WorkspaceStore } from '../workspace/workspace-store'
import type { PreviewService } from '../preview/preview-service'
import type { SqliteService } from '../data/sqlite-service'
import type { HardwareService } from '../hardware/hardware-service'
import type { ToolsService } from '../tools/tools-service'
import type { SecurityService } from '../security/security-service'
import type { CheckpointService } from '../time-machine/checkpoint-service'
import type { ApiClientService } from '../network/api-client-service'
import type { ApiWsEvent } from '@shared/api-client'
import type { GitHubApiService } from '../github/github-api'
import { SenderTerminals } from './sender-terminals'

const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,100}$/
const MAX_TURNS = 400
const MAX_TURN_LENGTH = 400_000
const MAX_CLIPBOARD_LENGTH = 5_000_000

interface RegisterIpcOptions {
  settingsStore: SettingsStore
  workspaceStore: WorkspaceStore
  modelManager: ModelManager
  projectFiles: ProjectFiles
  editorSessionStore: EditorSessionStore
  gitService: GitService
  githubAuth: GitHubAuthService
  searchService: SearchService
  terminalService: TerminalService
  packageService: PackageService
  apiKeyStore: ApiKeyStore
  deployTokenStore: DeployTokenStore
  deployService: DeployService
  agentService: AgentService
  codebaseIndexService: CodebaseIndexService
  debugService: DebugService
  testService: TestService
  formatService: FormatService
  eslintService: EslintService
  lspManager: LspManager
  logger: AppLogger
  extensionManager: ExtensionManager
  previewService: PreviewService
  sqliteService: SqliteService
  githubApiService: GitHubApiService
  hardwareService: HardwareService
  toolsService: ToolsService
  securityService: SecurityService
  checkpointService: CheckpointService
  apiClientService: ApiClientService
}

const MAX_PATH_LENGTH = 4_096
const MAX_NAME_LENGTH = 512

function readString(raw: unknown, label: string, maxLength: number, allowEmpty = false): string {
  if (typeof raw !== 'string' || raw.length > maxLength || (!allowEmpty && raw.length === 0)) {
    throw new Error(`The ${label} is not valid.`)
  }
  return raw
}

function readStringArray(raw: unknown, label: string, maxItems: number): string[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > maxItems) {
    throw new Error(`The ${label} is not valid.`)
  }
  return raw.map((item) => readString(item, 'file path', MAX_PATH_LENGTH))
}

function readInteger(raw: unknown, label: string, min: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < min || raw > max) {
    throw new Error(`The ${label} is not valid.`)
  }
  return raw
}

function readGlobField(raw: unknown, label: string): string {
  const value = raw === undefined || raw === null ? '' : raw
  const text = readString(value, label, MAX_GLOB_LENGTH * MAX_GLOB_PATTERNS, true)
  if (text.split(',').length > MAX_GLOB_PATTERNS * 2) throw new Error(`The ${label} is not valid.`)
  return parseGlobPatterns(text).join(',')
}

function parseSearchRequest(raw: unknown): ProjectSearchRequest {
  if (!isRecord(raw)) throw new Error('The search request is not valid.')
  return {
    query: readString(raw.query, 'search text', MAX_SEARCH_QUERY_LENGTH, true),
    include: readGlobField(raw.include, 'include pattern'),
    exclude: readGlobField(raw.exclude, 'exclude pattern'),
    caseSensitive: raw.caseSensitive === true,
    regex: raw.regex === true
  }
}

function parseReplaceAllRequest(raw: unknown): ProjectReplaceRequest {
  const base = parseSearchRequest(raw)
  if (!isRecord(raw)) throw new Error('The replace request is not valid.')
  return { ...base, replacement: readString(raw.replacement, 'replacement text', MAX_REPLACEMENT_LENGTH, true) }
}

function parseReplaceOneRequest(raw: unknown): ProjectReplaceOneRequest {
  if (!isRecord(raw)) throw new Error('The replace request is not valid.')
  return {
    path: readString(raw.path, 'file path', MAX_PATH_LENGTH),
    line: readInteger(raw.line, 'line number', 1, 10_000_000),
    column: readInteger(raw.column, 'column number', 1, 10_000_000),
    length: readInteger(raw.length, 'match length', 0, 10_000),
    query: readString(raw.query, 'search text', MAX_SEARCH_QUERY_LENGTH),
    caseSensitive: raw.caseSensitive === true,
    regex: raw.regex === true,
    replacement: readString(raw.replacement, 'replacement text', MAX_REPLACEMENT_LENGTH, true)
  }
}

const PACKAGE_ECOSYSTEMS: PackageEcosystem[] = ['python', 'node']
const PACKAGE_ACTIONS: PackageAction[] = ['install', 'uninstall', 'upgrade']

function parsePackageJobRequest(raw: unknown): PackageJobRequest {
  if (!isRecord(raw)) throw new Error('The package request is not valid.')
  const ecosystem = raw.ecosystem
  const action = raw.action
  if (typeof ecosystem !== 'string' || !(PACKAGE_ECOSYSTEMS as string[]).includes(ecosystem)) {
    throw new Error('The package request is not valid.')
  }
  if (typeof action !== 'string' || !(PACKAGE_ACTIONS as string[]).includes(action)) {
    throw new Error('The package request is not valid.')
  }
  return {
    ecosystem: ecosystem as PackageEcosystem,
    action: action as PackageAction,
    name: readString(raw.name, 'package name', 300).trim()
  }
}


function parseApiKeyProvider(raw: unknown): ApiKeyProvider {
  if (typeof raw !== 'string') throw new Error('The provider is not valid.')
  const providers: ApiKeyProvider[] = ['gemini', 'openai', 'anthropic', 'openrouter']
  if (!providers.includes(raw as ApiKeyProvider)) throw new Error('The provider is not valid.')
  return raw as ApiKeyProvider
}

function parseDeployProvider(raw: unknown): DeployProvider {
  if (raw !== 'vercel' && raw !== 'cloudflare') throw new Error('The deploy provider is not valid.')
  return raw
}

function resolvePreviewWorkspace(rootPath: string | null, rawCwd: unknown): string {
  if (!rootPath) throw new Error('Open a folder first.')
  if (rawCwd === undefined || rawCwd === null) return rootPath
  if (typeof rawCwd !== 'string') throw new Error('The preview folder is not valid.')
  const requested = rawCwd.trim()
  if (requested.length === 0) return rootPath
  const root = path.resolve(rootPath)
  const target = path.resolve(requested)
  if (!(isContainedPath(root, target) && isContainedPath(target, root))) {
    throw new Error('The preview folder must match the open folder.')
  }
  return rootPath
}

function parseDeployRequest(raw: unknown): { provider: DeployProvider; folderPath: string | null; projectName: string } {
  if (!isRecord(raw)) throw new Error('The deploy request is not valid.')
  const provider = parseDeployProvider(raw.provider)
  const folderPath =
    raw.folderPath === null || raw.folderPath === undefined
      ? null
      : readString(raw.folderPath, 'folder path', MAX_PATH_LENGTH, true)
  const projectName = readString(raw.projectName, 'project name', 200)
  return { provider, folderPath, projectName }
}

interface ActiveChat {
  controller: AbortController
  senderId: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'AbortError'
  )
}

function parseChatRequest(raw: unknown): ChatStreamRequest {
  if (!isRecord(raw)) throw new Error('The chat request is not valid.')

  const { requestId, model, messages } = raw

  if (typeof requestId !== 'string' || !REQUEST_ID_PATTERN.test(requestId)) {
    throw new Error('The chat request ID is not valid.')
  }

  if (typeof model !== 'string' || model.trim().length === 0 || model.length > 200) {
    throw new Error('Select a model before sending a message.')
  }

  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_TURNS) {
    throw new Error('The conversation is too long to send.')
  }

  const turns: ChatTurn[] = []
  for (const item of messages) {
    if (!isRecord(item)) throw new Error('The conversation contains an invalid message.')

    const { role, content } = item
    if (role !== 'user' && role !== 'assistant') {
      throw new Error('The conversation contains an invalid message role.')
    }
    if (
      typeof content !== 'string' ||
      content.trim().length === 0 ||
      content.length > MAX_TURN_LENGTH
    ) {
      throw new Error('The conversation contains an empty or oversized message.')
    }

    turns.push({ role, content })
  }

  if (turns[turns.length - 1]?.role !== 'user') {
    throw new Error('The last message must be from you.')
  }

  return { requestId, model: model.trim(), messages: turns }
}

function parseAICodingRequest(raw: unknown): AICodingRequest {
  if (!isRecord(raw)) throw new Error('The AI coding request is not valid.')
  const { requestId, task, model, filePath, selection, diagnostic, context } = raw
  if (typeof requestId !== 'string' || !REQUEST_ID_PATTERN.test(requestId)) {
    throw new Error('The AI coding request ID is not valid.')
  }
  const tasks = ['explain', 'fix', 'refactor', 'generate-from-comment', 'generate-docs', 'suggest-imports', 'explain-diagnostic']
  if (typeof task !== 'string' || !tasks.includes(task)) {
    throw new Error('The AI coding task is not valid.')
  }
  if (typeof model !== 'string' || model.trim().length === 0 || model.length > 200) {
    throw new Error('Select a model before running an AI coding action.')
  }
  if (typeof selection !== 'string' || selection.trim().length === 0 || selection.length > 100000) {
    throw new Error('Select some code first.')
  }
  return {
    requestId,
    task: task as AICodingRequest['task'],
    model: model.trim(),
    filePath: typeof filePath === 'string' ? filePath : null,
    selection,
    diagnostic: typeof diagnostic === 'string' ? diagnostic : null,
    context: typeof context === 'string' ? context : null
  }
}

function compareVersions(left: string, right: string): number {
  const parse = (value: string): number[] =>
    value
      .split('.')
      .map((part) => Number.parseInt(part.replace(/[^0-9].*$/, ''), 10))
      .map((part) => (Number.isFinite(part) ? part : 0))
  const a = parse(left)
  const b = parse(right)
  const length = Math.max(a.length, b.length)
  for (let index = 0; index < length; index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0)
    if (diff !== 0) return Math.sign(diff)
  }
  return 0
}

export function registerIpc({
  settingsStore,
  workspaceStore,
  modelManager,
  projectFiles,
  editorSessionStore,
  gitService,
  githubAuth,
  searchService,
  terminalService,
  packageService,
  apiKeyStore,
  deployTokenStore,
  deployService,
  agentService,
  codebaseIndexService,
  debugService,
  testService,
  formatService,
  eslintService,
  lspManager,
  logger,
  extensionManager,
  previewService,
  sqliteService,
  githubApiService,
  hardwareService,
  toolsService,
  securityService,
  checkpointService,
  apiClientService
}: RegisterIpcOptions): () => void {
  void githubApiService
  void hardwareService
  void toolsService
  void securityService
  void checkpointService
  const activeChats = new Map<string, ActiveChat>()
  const activeAICoding = new Map<string, ActiveChat>()
  const activeModelPulls = new Map<string, AbortController>()
  const activeAutocompletes = new Map<string, AbortController>()
  const activeAgents = new Map<string, AbortController>()
  const busySenders = new Set<number>()
  const senderTerminals = new SenderTerminals(terminalService)

  const runChat = async (
    sender: WebContents,
    request: ChatStreamRequest,
    entry: ActiveChat,
    context: ChatContext
  ): Promise<void> => {
    const emit = (
      payload:
        | { type: 'delta'; content: string }
        | { type: 'done'; reason: 'complete' | 'stopped' }
        | { type: 'error'; message: string }
    ): void => {
      if (sender.isDestroyed()) return
      sender.send(IPC.chatEvent, { requestId: request.requestId, ...payload })
    }

    const messages: ProviderMessage[] = []
    const systemPrompt = context.settings.systemPrompt.trim()
    if (systemPrompt.length > 0) {
      messages.push({ role: 'system', content: systemPrompt })
    }
    messages.push(...request.messages)

    const abortOnDestroy = (): void => entry.controller.abort()
    sender.once('destroyed', abortOnDestroy)

    try {
      await context.provider.streamChat(
        {
          model: request.model,
          messages,
          temperature: context.settings.temperature
        },
        entry.controller.signal,
        (content) => emit({ type: 'delta', content })
      )
      emit({ type: 'done', reason: entry.controller.signal.aborted ? 'stopped' : 'complete' })
    } catch (error) {
      if (entry.controller.signal.aborted || isAbortError(error)) {
        emit({ type: 'done', reason: 'stopped' })
      } else {
        emit({ type: 'error', message: userMessageFromError(error) })
      }
    } finally {
      if (!sender.isDestroyed()) sender.removeListener('destroyed', abortOnDestroy)
      if (activeChats.get(request.requestId) === entry) {
        activeChats.delete(request.requestId)
      }
    }
  }

  const runAICoding = async (
    sender: WebContents,
    request: AICodingRequest,
    entry: ActiveChat,
    context: ChatContext
  ): Promise<void> => {
    const emit = (payload: { type: 'delta'; content: string } | { type: 'done'; reason: 'complete' | 'stopped' } | { type: 'error'; message: string }): void => {
      if (sender.isDestroyed()) return
      sender.send(IPC.aiCodingEvent, { requestId: request.requestId, ...payload })
    }

    const { system, user } = buildAICodingPrompt(
      request.task,
      request.selection,
      request.filePath,
      request.context ?? request.diagnostic ?? undefined
    )

    const messages: ProviderMessage[] = []
    const systemPrompt = context.settings.systemPrompt.trim()
    if (systemPrompt.length > 0) messages.push({ role: 'system', content: systemPrompt })
    messages.push({ role: 'system', content: system })
    messages.push({ role: 'user', content: user })

    const abortOnDestroy = (): void => entry.controller.abort()
    sender.once('destroyed', abortOnDestroy)
    try {
      await context.provider.streamChat(
        { model: request.model, messages, temperature: context.settings.temperature },
        entry.controller.signal,
        (content) => emit({ type: 'delta', content })
      )
      emit({ type: 'done', reason: entry.controller.signal.aborted ? 'stopped' : 'complete' })
    } catch (error) {
      if (entry.controller.signal.aborted || isAbortError(error)) emit({ type: 'done', reason: 'stopped' })
      else emit({ type: 'error', message: userMessageFromError(error) })
    } finally {
      if (!sender.isDestroyed()) sender.removeListener('destroyed', abortOnDestroy)
      if (activeAICoding.get(request.requestId) === entry) activeAICoding.delete(request.requestId)
    }
  }

  ipcMain.handle(IPC.appInfo, () => ({
    name: 'Cometflow IDE',
    version: app.getVersion(),
    platform: process.platform,
    dataPath: app.getPath('userData')
  }))

  ipcMain.handle(IPC.appOpenExternal, async (_event, raw: unknown) => {
    if (typeof raw !== 'string') throw new Error('Only http and https links can be opened.')
    await openExternalSafe(raw)
  })

  ipcMain.handle(IPC.appGetLogPath, () => logger.path)

  ipcMain.handle(IPC.appOpenLogFile, async () => {
    await shell.openPath(logger.path)
  })

  ipcMain.handle(IPC.appLogError, (_event, raw: unknown) => {
    if (typeof raw !== 'string') return
    logger.error(raw.slice(0, 4000))
  })

  ipcMain.handle(IPC.appCheckForUpdates, async () => {
    const currentVersion = app.getVersion()
    try {
      const response = await fetch('https://api.github.com/repos/X-Studios-ops/Cometflow-Code-IDE/releases/latest', {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Cometflow IDE' },
        signal: AbortSignal.timeout(5_000)
      })
      if (!response.ok) {
        return {
          currentVersion,
          latestVersion: null,
          releaseUrl: null,
          hasUpdate: false,
          message: 'Could not check for updates right now. Try again later.'
        }
      }
      const data = (await response.json()) as { tag_name?: unknown; html_url?: unknown }
      const latestVersion = typeof data.tag_name === 'string' ? data.tag_name.replace(/^v/i, '') : null
      const releaseUrl = typeof data.html_url === 'string' ? data.html_url : null
      const hasUpdate = latestVersion !== null && compareVersions(latestVersion, currentVersion) > 0
      return {
        currentVersion,
        latestVersion,
        releaseUrl,
        hasUpdate,
        message: hasUpdate
          ? `Version ${latestVersion} is available.`
          : 'You are on the latest version.'
      }
    } catch (error) {
      const timedOut =
        typeof error === 'object' &&
        error !== null &&
        (error as { name?: unknown }).name === 'AbortError'
      return {
        currentVersion,
        latestVersion: null,
        releaseUrl: null,
        hasUpdate: false,
        message: timedOut
          ? 'Could not check for updates. The request timed out. Try again later.'
          : 'Could not check for updates. Check your internet connection and try again.'
      }
    }
  })

  ipcMain.handle(IPC.clipboardWriteText, (_event, raw: unknown) => {
    if (typeof raw !== 'string' || raw.length > MAX_CLIPBOARD_LENGTH) {
      throw new Error('The text is too large to copy.')
    }
    clipboard.writeText(raw)
  })

  ipcMain.handle(IPC.settingsGet, () => settingsStore.get())
  ipcMain.handle(IPC.settingsSave, (_event, raw: unknown) => settingsStore.save(raw))

  ipcMain.handle(IPC.modelsDetect, () => modelManager.detect())

  ipcMain.handle(IPC.modelsPull, (event, raw: unknown) => {
    const model = readString(raw, 'model', 200)
    const sender = event.sender
    const jobId = `model-pull-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const controller = new AbortController()
    activeModelPulls.set(jobId, controller)

    void (async () => {
      try {
        await modelManager.pullModel(model, (progress) => {
          if (!sender.isDestroyed()) {
            sender.send(IPC.modelsPullEvent, {
              type: 'progress',
              model,
              progress: {
                status: progress.status,
                completed: progress.completed,
                total: progress.total,
                percent: progress.percent
              }
            } satisfies ModelPullEvent)
          }
        }, controller.signal)
        if (!sender.isDestroyed()) {
          sender.send(IPC.modelsPullEvent, { type: 'done', model, message: `Pulled ${model}.` } satisfies ModelPullEvent)
        }
      } catch (error) {
        if (!sender.isDestroyed()) {
          const message = error instanceof Error ? error.message : 'The pull failed.'
          sender.send(IPC.modelsPullEvent, { type: 'error', model, message } satisfies ModelPullEvent)
        }
      } finally {
        activeModelPulls.delete(jobId)
      }
    })()

    return { jobId }
  })

  ipcMain.handle(IPC.modelsPullCancel, (_event, raw: unknown) => {
    const jobId = readString(raw, 'pull job', 80)
    const controller = activeModelPulls.get(jobId)
    if (controller) controller.abort()
  })

  ipcMain.handle(IPC.modelsDelete, (_event, raw: unknown) => modelManager.deleteModel(readString(raw, 'model', 200)))

  ipcMain.handle(IPC.workspaceLoad, () => workspaceStore.load())
  ipcMain.handle(IPC.workspaceSave, (_event, raw: unknown) => workspaceStore.save(raw))

  ipcMain.handle(IPC.chatStart, async (event, raw: unknown) => {
    const request = parseChatRequest(raw)
    const senderId = event.sender.id
    const senderIsBusy =
      busySenders.has(senderId) ||
      Array.from(activeChats.values()).some((chat) => chat.senderId === senderId)

    if (senderIsBusy) {
      throw new Error('A reply is already running. Stop it or wait for it to finish.')
    }

    busySenders.add(senderId)
    try {
      const context = await modelManager.prepareChat()
      if (event.sender.isDestroyed()) {
        throw new Error('The window closed before the reply could start.')
      }

      const entry: ActiveChat = { controller: new AbortController(), senderId }
      activeChats.set(request.requestId, entry)
      void runChat(event.sender, request, entry, context)
      return { accepted: true as const }
    } finally {
      busySenders.delete(senderId)
    }
  })

  ipcMain.handle(IPC.chatCancel, (event, raw: unknown) => {
    if (typeof raw !== 'string' || raw.length > 100) return

    const chat = activeChats.get(raw)
    if (chat && chat.senderId === event.sender.id) {
      chat.controller.abort()
    }
  })

  ipcMain.handle(IPC.aiCodingRun, async (event, raw: unknown) => {
    const request = parseAICodingRequest(raw)
    const senderId = event.sender.id
    if (activeAICoding.has(request.requestId)) {
      throw new Error('This request is already running.')
    }

    const context = await modelManager.prepareChat()
    if (event.sender.isDestroyed()) throw new Error('The window closed before the reply could start.')

    const entry: ActiveChat = { controller: new AbortController(), senderId }
    activeAICoding.set(request.requestId, entry)
    void runAICoding(event.sender, request, entry, context)
    return { accepted: true as const }
  })

  ipcMain.handle(IPC.aiCodingCancel, (event, raw: unknown) => {
    if (typeof raw !== 'string' || raw.length > 100) return
    const entry = activeAICoding.get(raw)
    if (entry && entry.senderId === event.sender.id) entry.controller.abort()
  })

  ipcMain.handle(IPC.projectOpenDialog, async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      title: 'Open a folder',
      buttonLabel: 'Open folder',
      properties: ['openDirectory']
    }
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled) return null

    const selected = result.filePaths[0]
    if (!selected) return null
    const previous = projectFiles.rootPath
    const opened = await projectFiles.open(selected)
    if (opened.path !== previous) {
      terminalService.killAll()
      lspManager.stopAll()
    }
    return opened
  })

  ipcMain.handle(IPC.projectOpen, async (_event, raw: unknown) => {
    const previous = projectFiles.rootPath
    const opened = await projectFiles.open(readString(raw, 'folder path', MAX_PATH_LENGTH))
    if (opened.path !== previous) {
      terminalService.killAll()
      lspManager.stopAll()
    }
    return opened
  })

  ipcMain.handle(IPC.projectClose, () => {
    terminalService.killAll()
    lspManager.stopAll()
    void debugService.stop()
    void previewService.stop()
    sqliteService.dispose()
    projectFiles.close()
  })

  ipcMain.handle(IPC.projectList, (_event, rawPath: unknown, rawIncludeIgnored: unknown) =>
    projectFiles.list(
      readString(rawPath, 'folder path', MAX_PATH_LENGTH, true),
      rawIncludeIgnored === true
    )
  )

  ipcMain.handle(IPC.projectReadFile, (_event, rawPath: unknown) =>
    projectFiles.readFile(readString(rawPath, 'file path', MAX_PATH_LENGTH))
  )

  ipcMain.handle(IPC.projectWriteFile, (_event, rawPath: unknown, rawContent: unknown) =>
    projectFiles.writeFile(
      readString(rawPath, 'file path', MAX_PATH_LENGTH),
      readString(rawContent, 'file text', MAX_SAVE_LENGTH, true)
    )
  )

  ipcMain.handle(IPC.projectCreateFile, (_event, rawDir: unknown, rawName: unknown) =>
    projectFiles.createFile(
      readString(rawDir, 'folder path', MAX_PATH_LENGTH, true),
      readString(rawName, 'name', MAX_NAME_LENGTH)
    )
  )

  ipcMain.handle(IPC.projectCreateFolder, (_event, rawDir: unknown, rawName: unknown) =>
    projectFiles.createFolder(
      readString(rawDir, 'folder path', MAX_PATH_LENGTH, true),
      readString(rawName, 'name', MAX_NAME_LENGTH)
    )
  )

  ipcMain.handle(IPC.projectRename, (_event, rawPath: unknown, rawName: unknown) =>
    projectFiles.rename(
      readString(rawPath, 'file path', MAX_PATH_LENGTH),
      readString(rawName, 'name', MAX_NAME_LENGTH)
    )
  )

  ipcMain.handle(IPC.projectDelete, (_event, rawPath: unknown) =>
    projectFiles.remove(readString(rawPath, 'file path', MAX_PATH_LENGTH))
  )

  ipcMain.handle(IPC.projectSearchFiles, (_event, rawIncludeIgnored: unknown) =>
    projectFiles.searchFiles(rawIncludeIgnored === true)
  )

  ipcMain.handle(IPC.projectPreviewWrite, (_event, rawPath: unknown, rawContent: unknown) =>
    projectFiles.previewWrite(
      readString(rawPath, 'file path', MAX_PATH_LENGTH),
      readString(rawContent, 'file text', MAX_SAVE_LENGTH, true)
    )
  )

  ipcMain.handle(IPC.projectApplyWrite, (_event, rawPath: unknown, rawContent: unknown) =>
    projectFiles.applyWrite(
      readString(rawPath, 'file path', MAX_PATH_LENGTH),
      readString(rawContent, 'file text', MAX_SAVE_LENGTH, true)
    )
  )

  ipcMain.handle(IPC.searchProject, (_event, raw: unknown) => searchService.search(parseSearchRequest(raw)))
  ipcMain.handle(IPC.searchReplaceAll, (_event, raw: unknown) =>
    searchService.replaceAll(parseReplaceAllRequest(raw))
  )
  ipcMain.handle(IPC.searchReplaceOne, (_event, raw: unknown) =>
    searchService.replaceOne(parseReplaceOneRequest(raw))
  )

  ipcMain.handle(IPC.terminalCreate, async (event) => {
    const sender = event.sender
    const senderId = sender.id
    const result = await terminalService.create((terminalEvent) => {
      if (terminalEvent.type === 'exit') {
        senderTerminals.remove(senderId, terminalEvent.id)
      }
      if (!sender.isDestroyed()) sender.send(IPC.terminalEvent, terminalEvent)
    })
    if (result.ok && result.id) {
      // Shells must not stay alive after their window is gone.
      senderTerminals.add(sender, result.id)
    }
    return result
  })
  ipcMain.handle(IPC.terminalWrite, (_event, rawId: unknown, rawData: unknown) =>
    terminalService.write(
      readString(rawId, 'terminal', 64),
      readString(rawData, 'terminal input', MAX_TERMINAL_INPUT, true)
    )
  )
  ipcMain.handle(IPC.terminalKill, (_event, rawId: unknown) => {
    terminalService.kill(readString(rawId, 'terminal', 64))
  })
  ipcMain.handle(IPC.terminalRunCommands, () => terminalService.runCommands())

  ipcMain.handle(IPC.packagesList, () => packageService.list())
  ipcMain.handle(IPC.packagesRun, (event, raw: unknown) => {
    const sender = event.sender
    const request = parsePackageJobRequest(raw)
    return packageService.startJob(request, (jobEvent) => {
      if (!sender.isDestroyed()) sender.send(IPC.packagesEvent, jobEvent)
    })
  })

  ipcMain.handle(IPC.formatDocument, async (_event, raw: unknown) => {
    if (!isRecord(raw)) throw new Error('The format request is not valid.')
    const path = readString(raw.path, 'path', MAX_PATH_LENGTH)
    const language = readString(raw.language, 'language', 64)
    const content = readString(raw.content, 'content', 4_000_000, true)
    const formatted = await formatService.format(language, path, content)
    return { content: formatted }
  })

  ipcMain.handle(IPC.eslintLintFile, async (_event, raw: unknown) => {
    if (!isRecord(raw)) throw new Error('The ESLint request is not valid.')
    const cwd = readString(raw.cwd, 'cwd', MAX_PATH_LENGTH)
    const filePath = readString(raw.filePath, 'filePath', MAX_PATH_LENGTH)
    return eslintService.lintFile(cwd, filePath)
  })

  ipcMain.handle(IPC.eslintLintProject, async (_event, raw: unknown) => {
    if (!isRecord(raw)) throw new Error('The ESLint request is not valid.')
    const cwd = readString(raw.cwd, 'cwd', MAX_PATH_LENGTH)
    return eslintService.lintProject(cwd)
  })

  ipcMain.handle(IPC.lspStart, async (_event, raw: unknown) => {
    if (!isRecord(raw)) throw new Error('The LSP start request is not valid.')
    const language = readString(raw.language, 'language', 32)
    const rootPath = readString(raw.rootPath, 'rootPath', MAX_PATH_LENGTH)
    lspManager.start(language as 'typescript' | 'python', rootPath)
  })

  ipcMain.handle(IPC.lspStop, async (_event, raw: unknown) => {
    if (!isRecord(raw)) throw new Error('The LSP stop request is not valid.')
    const language = readString(raw.language, 'language', 32)
    lspManager.stop(language as 'typescript' | 'python')
  })

  ipcMain.handle(IPC.lspRequest, async (_event, raw: unknown) => {
    if (!isRecord(raw)) throw new Error('The LSP request is not valid.')
    const language = readString(raw.language, 'language', 32)
    const method = readString(raw.method, 'method', 128)
    return lspManager.request(language as 'typescript' | 'python', method, raw.params)
  })

  ipcMain.handle(IPC.lspNotify, async (_event, raw: unknown) => {
    if (!isRecord(raw)) throw new Error('The LSP notify request is not valid.')
    const language = readString(raw.language, 'language', 32)
    const method = readString(raw.method, 'method', 128)
    lspManager.notify(language as 'typescript' | 'python', method, raw.params)
  })

  ipcMain.handle(IPC.apiKeysGet, () => apiKeyStore.statuses())

  ipcMain.handle(IPC.apiKeysSave, async (_event, rawProvider: unknown, rawKey: unknown) => {
    const provider = parseApiKeyProvider(rawProvider)
    const key = readString(rawKey, 'API key', 4096)
    await apiKeyStore.saveKey(provider, key)
    return apiKeyStore.status(provider)
  })

  ipcMain.handle(IPC.apiKeysRemove, async (_event, rawProvider: unknown) => {
    const provider = parseApiKeyProvider(rawProvider)
    await apiKeyStore.removeKey(provider)
    return apiKeyStore.status(provider)
  })

  ipcMain.handle(IPC.apiKeysVerify, async (_event, rawProvider: unknown) => {
    const provider = parseApiKeyProvider(rawProvider)
    const key = await apiKeyStore.loadKey(provider)
    if (!key) {
      return apiKeyStore.status(provider)
    }
    const cloudProvider = modelManager.createCloudProvider(provider, key)
    const verification = await cloudProvider.verifyKey(AbortSignal.timeout(15_000))
    await apiKeyStore.markVerified(provider, verification.valid)
    return apiKeyStore.status(provider)
  })

  ipcMain.handle(IPC.deployGet, () => deployTokenStore.statuses())

  ipcMain.handle(IPC.deploySave, async (_event, rawProvider: unknown, rawToken: unknown) => {
    const provider = parseDeployProvider(rawProvider)
    const token = readString(rawToken, 'deploy token', 4096)
    await deployTokenStore.saveToken(provider, token)
    return deployTokenStore.status(provider)
  })

  ipcMain.handle(IPC.deployRemove, async (_event, rawProvider: unknown) => {
    const provider = parseDeployProvider(rawProvider)
    await deployTokenStore.removeToken(provider)
    return deployTokenStore.status(provider)
  })

  ipcMain.handle(IPC.deployVerify, async (_event, rawProvider: unknown) => {
    const provider = parseDeployProvider(rawProvider)
    const token = await deployTokenStore.loadToken(provider)
    if (!token) return deployTokenStore.status(provider)
    const result = await deployService.verify(provider, token)
    await deployTokenStore.markVerified(provider, result.valid)
    return deployTokenStore.status(provider)
  })

  ipcMain.handle(IPC.deployRun, (event, raw: unknown) => {
    const sender = event.sender
    const request = parseDeployRequest(raw)
    const provider = request.provider
    const jobId = `deploy-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    void (async () => {
      try {
        const token = await deployTokenStore.loadToken(provider)
        if (!token) throw new Error('Save a deploy token in Settings first.')
        const result = await deployService.deploy(provider, token, request.folderPath, request.projectName, (progress) => {
          if (!sender.isDestroyed()) sender.send(IPC.deployEvent, { ...progress, jobId })
        })
        if (!sender.isDestroyed()) {
          sender.send(IPC.deployEvent, {
            jobId,
            provider,
            state: result.state,
            message: result.message,
            url: result.url
          })
        }
      } catch (error) {
        if (!sender.isDestroyed()) {
          sender.send(IPC.deployEvent, {
            jobId,
            provider,
            state: 'failed',
            message: error instanceof Error ? error.message : 'The deploy failed.',
            url: null
          })
        }
      }
    })()
    return { jobId }
  })

  ipcMain.handle(IPC.cloudModelsList, () => modelManager.listCloudModels())

  ipcMain.handle(IPC.autocompleteComplete, async (_event, raw: unknown) => {
    if (!isRecord(raw)) throw new Error('The autocomplete request is not valid.')
    const requestId = readString(raw.requestId, 'request id', 100)
    const model = readString(raw.model, 'model', 200)
    if (model.includes('::')) {
      throw new Error('Autocomplete only uses local Ollama models.')
    }
    const prefix = readString(raw.prefix, 'prefix', 8000, true)
    const suffix = readString(raw.suffix, 'suffix', 2000, true)
    const maxCharsRaw = raw.maxChars
    const maxChars =
      typeof maxCharsRaw === 'number' && Number.isFinite(maxCharsRaw)
        ? Math.min(1024, Math.max(1, Math.floor(maxCharsRaw)))
        : DEFAULT_AUTOCOMPLETE_MAX_CHARS

    const controller = new AbortController()
    activeAutocompletes.set(requestId, controller)
    try {
      const settings = await settingsStore.get()
      const rawSuggestion = await requestOllamaCompletion({
        baseUrl: settings.ollamaUrl,
        model,
        prefix,
        suffix,
        maxChars,
        signal: controller.signal
      })
      const suggestion = cleanAutocompleteSuggestion(rawSuggestion, suffix, maxChars)
      return { suggestion }
    } finally {
      if (activeAutocompletes.get(requestId) === controller) {
        activeAutocompletes.delete(requestId)
      }
    }
  })

  ipcMain.handle(IPC.autocompleteCancel, (_event, raw: unknown) => {
    if (typeof raw !== 'string' || raw.length > 100) return
    const controller = activeAutocompletes.get(raw)
    if (controller) controller.abort()
  })

  ipcMain.handle(IPC.agentRun, async (event, raw: unknown) => {
    if (!isRecord(raw)) throw new Error('The agent request is not valid.')
    const requestId = readString(raw.requestId, 'request id', 100)
    const prompt = readString(raw.prompt, 'task', 100_000, true)
    if (prompt.trim().length === 0) throw new Error('Enter a task for the agent.')
    const modeRaw = raw.mode
    const mode = modeRaw === 'ask' || modeRaw === 'plan' || modeRaw === 'agent' || modeRaw === 'review' ? modeRaw : 'agent'
    const scopeRaw = raw.scope
    if (scopeRaw !== 'project' && scopeRaw !== 'folder' && scopeRaw !== 'file') {
      throw new Error('The agent scope is not valid.')
    }
    const scope = scopeRaw
    const scopePath =
      raw.scopePath === null || raw.scopePath === undefined
        ? null
        : readString(raw.scopePath, 'scope path', MAX_PATH_LENGTH, true)
    const openFilePath =
      raw.openFilePath === null || raw.openFilePath === undefined
        ? null
        : readString(raw.openFilePath, 'open file', MAX_PATH_LENGTH, true)

    const sender = event.sender
    const controller = new AbortController()
    activeAgents.set(requestId, controller)
    const emit = (payload: unknown) => {
      if (!sender.isDestroyed()) sender.send(IPC.agentEvent, payload)
    }

    void agentService
      .run({ requestId, mode, prompt, scope, scopePath, openFilePath }, controller.signal, emit as (event: AgentEvent) => void)
      .finally(() => {
        if (activeAgents.get(requestId) === controller) activeAgents.delete(requestId)
        agentService.clearRequest(requestId)
      })

    return { accepted: true as const }
  })

  ipcMain.handle(IPC.agentCancel, (_event, raw: unknown) => {
    if (typeof raw !== 'string' || raw.length > 100) return
    const controller = activeAgents.get(raw)
    if (controller) controller.abort()
    agentService.pause(raw)
    agentService.resume(raw)
  })

  ipcMain.handle(IPC.agentPause, (_event, raw: unknown) => {
    if (typeof raw !== 'string' || raw.length > 100) return
    agentService.pause(raw)
  })

  ipcMain.handle(IPC.agentResume, (_event, raw: unknown) => {
    if (typeof raw !== 'string' || raw.length > 100) return
    agentService.resume(raw)
  })

  ipcMain.handle(IPC.agentApply, async (event, raw: unknown) => {
    if (!isRecord(raw)) throw new Error('The agent apply request is not valid.')
    const requestId = readString(raw.requestId, 'request id', 100)
    const planRaw = raw.plan
    if (!isRecord(planRaw) || typeof planRaw.summary !== 'string' || !Array.isArray(planRaw.operations)) {
      throw new Error('The agent plan is not valid.')
    }
    const plan = planRaw as unknown as AgentPlan
    const approvedPaths = readStringArray(raw.approvedPaths, 'approved files', 1000)
    const sender = event.sender
    const emit = (payload: unknown) => {
      if (!sender.isDestroyed()) sender.send(IPC.agentEvent, payload)
    }
    return await agentService.apply(plan, approvedPaths, emit as (event: AgentEvent) => void, requestId)
  })

  ipcMain.handle(IPC.agentUndo, async () => {
    await agentService.undoLast()
    return { ok: true as const }
  })

  ipcMain.handle(IPC.agentCheckpoints, async () => {
    return agentService.checkpoints()
  })

  ipcMain.handle(IPC.agentRestoreCheckpoint, async (_event, raw: unknown) => {
    if (typeof raw !== 'string' || raw.length > 100) throw new Error('Checkpoint id is not valid.')
    await agentService.restoreCheckpoint(raw)
    return { ok: true as const }
  })

  ipcMain.handle(IPC.agentRecovery, async () => {
    return agentService.recovery()
  })

  let codebaseProgress = { indexed: 0, total: 0, ready: false }
  ipcMain.handle(IPC.codebaseIndexStart, async () => {
    const root = projectFiles.rootPath
    if (!root) throw new Error('Open a folder first.')
    codebaseIndexService.setRoot(root)
    await codebaseIndexService.load()
    codebaseProgress = { indexed: 0, total: 0, ready: codebaseIndexService.getIndex() !== null }
    void codebaseIndexService.build((indexed, total) => {
      codebaseProgress = { indexed, total, ready: indexed >= total && total > 0 }
    }).then((index) => {
      codebaseProgress = { indexed: codebaseProgress.total, total: codebaseProgress.total, ready: index !== null }
    })
    return { accepted: true as const }
  })

  ipcMain.handle(IPC.codebaseIndexCancel, () => {
    codebaseIndexService.cancel()
  })

  ipcMain.handle(IPC.codebaseIndexStatus, () => {
    return codebaseProgress
  })

  ipcMain.handle(IPC.codebaseIndexClear, async () => {
    await codebaseIndexService.clear()
    codebaseProgress = { indexed: 0, total: 0, ready: false }
  })

  ipcMain.handle(IPC.codebaseIndexSearch, (_event, raw: unknown) => {
    const question = typeof raw === 'string' ? raw : ''
    const index = codebaseIndexService.getIndex()
    if (!index) return []
    return rankFilesForQuestion(index, question, 12)
  })

  ipcMain.handle(IPC.codebaseIndexGet, () => {
    return codebaseIndexService.getIndex()
  })

  ipcMain.handle(IPC.editorSessionLoad, () => editorSessionStore.load())
  ipcMain.handle(IPC.editorSessionSave, (_event, raw: unknown) => editorSessionStore.save(raw))

  const gitRoot = (): string | null => projectFiles.rootPath

  ipcMain.handle(IPC.githubStatus, () => githubAuth.status())
  ipcMain.handle(IPC.githubStartDevice, () => githubAuth.startDeviceFlow())
  ipcMain.handle(IPC.githubPollDevice, (_event, raw: unknown) =>
    githubAuth.pollDeviceFlow(readString(raw, 'sign-in flow', 100))
  )
  ipcMain.handle(IPC.githubCancelDevice, (_event, raw: unknown) => {
    if (typeof raw === 'string' && raw.length <= 100) githubAuth.cancelDeviceFlow(raw)
  })
  ipcMain.handle(IPC.githubSignOut, () => githubAuth.signOut())

  ipcMain.handle(IPC.gitSnapshot, () => gitService.snapshot(gitRoot()))
  ipcMain.handle(IPC.gitHistory, (_event, raw: unknown) =>
    gitService.history(gitRoot(), typeof raw === 'number' ? raw : 15)
  )
  ipcMain.handle(IPC.gitDiff, (_event, rawPath: unknown, rawStaged: unknown) =>
    gitService.diff(gitRoot(), readString(rawPath, 'file path', MAX_PATH_LENGTH), rawStaged === true)
  )
  ipcMain.handle(IPC.gitStage, (_event, rawPaths: unknown) =>
    gitService.stage(gitRoot(), readStringArray(rawPaths, 'file list', 500))
  )
  ipcMain.handle(IPC.gitUnstage, (_event, rawPaths: unknown) =>
    gitService.unstage(gitRoot(), readStringArray(rawPaths, 'file list', 500))
  )
  ipcMain.handle(IPC.gitStageAll, () => gitService.stageAll(gitRoot()))
  ipcMain.handle(IPC.gitUnstageAll, () => gitService.unstageAll(gitRoot()))
  ipcMain.handle(IPC.gitCommit, (_event, raw: unknown) =>
    gitService.commit(gitRoot(), readString(raw, 'commit message', MAX_COMMIT_MESSAGE_LENGTH, true))
  )
  ipcMain.handle(IPC.gitCommitAndPush, (_event, raw: unknown) =>
    gitService.commitAndPush(gitRoot(), readString(raw, 'commit message', MAX_COMMIT_MESSAGE_LENGTH, true))
  )
  ipcMain.handle(IPC.gitPush, () => gitService.push(gitRoot()))
  ipcMain.handle(IPC.gitPull, () => gitService.pull(gitRoot()))
  ipcMain.handle(IPC.gitSync, () => gitService.sync(gitRoot()))
  ipcMain.handle(IPC.gitFetch, () => gitService.fetch(gitRoot()))
  ipcMain.handle(IPC.gitAbortMerge, () => gitService.abortMerge(gitRoot()))
  ipcMain.handle(IPC.gitCreateBranch, (_event, raw: unknown) =>
    gitService.createBranch(gitRoot(), readString(raw, 'branch name', 300))
  )
  ipcMain.handle(IPC.gitSwitchBranch, (_event, raw: unknown) =>
    gitService.switchBranch(gitRoot(), readString(raw, 'branch name', 300))
  )
  ipcMain.handle(IPC.gitStashPush, (_event, raw: unknown) => gitService.stashPush(gitRoot(), raw))
  ipcMain.handle(IPC.gitStashList, () => gitService.stashList(gitRoot()))
  ipcMain.handle(IPC.gitStashPop, (_event, raw: unknown) => gitService.stashPop(gitRoot(), raw))
  ipcMain.handle(IPC.gitStashDrop, (_event, raw: unknown) => gitService.stashDrop(gitRoot(), raw))
  ipcMain.handle(IPC.gitCherryPick, (_event, raw: unknown) => gitService.cherryPick(gitRoot(), readString(raw, 'commit hash', 200)))
  ipcMain.handle(IPC.gitBranchCompare, (_event, rawBase: unknown, rawTarget: unknown) => gitService.branchCompare(gitRoot(), readString(rawBase, 'base branch', 300), readString(rawTarget, 'target branch', 300)))
  ipcMain.handle(IPC.gitConflictVersions, (_event, raw: unknown) => gitService.conflictVersions(gitRoot(), readString(raw, 'file path', MAX_PATH_LENGTH)))
  ipcMain.handle(IPC.gitResolveConflict, (_event, rawPath: unknown, rawContent: unknown) => gitService.resolveConflict(gitRoot(), readString(rawPath, 'file path', MAX_PATH_LENGTH), rawContent))
  ipcMain.handle(IPC.gitContinueMerge, () => gitService.continueMerge(gitRoot()))
  ipcMain.handle(IPC.gitInit, () => gitService.init(gitRoot()))
  ipcMain.handle(IPC.gitSetRemote, (_event, raw: unknown) =>
    gitService.setRemote(gitRoot(), readString(raw, 'remote URL', 2048))
  )

  ipcMain.handle(IPC.gitChooseCloneTarget, async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      title: 'Choose where to clone the repository',
      buttonLabel: 'Clone here',
      properties: ['openDirectory', 'createDirectory']
    }
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled) return null
    return result.filePaths[0] ?? null
  })

  ipcMain.handle(IPC.gitClone, (event, rawUrl: unknown, rawParent: unknown) => {
    const sender = event.sender
    return gitService.clone(
      readString(rawUrl, 'repository URL', 2048),
      readString(rawParent, 'target folder', MAX_PATH_LENGTH),
      (progress) => {
        if (!sender.isDestroyed()) sender.send(IPC.gitCloneProgress, progress)
      }
    )
  })

  ipcMain.handle(IPC.extensionsList, () => extensionManager.getRecords())
  ipcMain.handle(IPC.extensionsSetEnabled, async (_event, rawId: unknown, rawEnabled: unknown) => {
    if (typeof rawId !== 'string' || typeof rawEnabled !== 'boolean') throw new Error('Invalid extension request.')
    return extensionManager.setEnabled(rawId, rawEnabled)
  })
  ipcMain.handle(IPC.extensionsReload, () => extensionManager.reload())
  ipcMain.handle(IPC.extensionsOpenFolder, async () => {
    const { shell } = await import('electron')
    await shell.openPath(extensionManager.getPluginsDir())
  })
  ipcMain.handle(IPC.extensionsRunCommand, async (_event, raw: unknown) => {
    if (typeof raw !== 'string') throw new Error('Invalid command.')
    await extensionManager.runCommand(raw)
  })

  ipcMain.handle(IPC.sqliteOpen, async (_event, rawPath: unknown) => {
    if (typeof rawPath !== 'string' || rawPath.length === 0) throw new Error('The database path is not valid.')
    return sqliteService.open(rawPath)
  })
  ipcMain.handle(IPC.sqliteTables, async () => ({ tables: sqliteService.tables() }))
  ipcMain.handle(IPC.sqliteSchema, async (_event, rawTable: unknown) => {
    if (typeof rawTable !== 'string') throw new Error('The table name is not valid.')
    return { sql: sqliteService.schema(rawTable) }
  })
  ipcMain.handle(IPC.sqliteQuery, async (_event, rawStatement: unknown) => {
    if (typeof rawStatement !== 'string' || rawStatement.length === 0) throw new Error('The SQL statement is not valid.')
    return sqliteService.query(rawStatement)
  })

  ipcMain.handle(IPC.githubApiListPulls, async (_event, owner: unknown, repo: unknown, state: unknown) => githubApiService.listPullRequests(readString(owner, 'owner', 100), readString(repo, 'repo', 100), state === 'closed' || state === 'all' ? state : 'open'))
  ipcMain.handle(IPC.githubApiGetPull, async (_event, owner: unknown, repo: unknown, number: unknown) => githubApiService.getPullRequest(readString(owner, 'owner', 100), readString(repo, 'repo', 100), readInteger(number, 'number', 1, 1000000)))
  ipcMain.handle(IPC.githubApiListPullFiles, async (_event, owner: unknown, repo: unknown, number: unknown) => githubApiService.listPullRequestFiles(readString(owner, 'owner', 100), readString(repo, 'repo', 100), readInteger(number, 'number', 1, 1000000)))
  ipcMain.handle(IPC.githubApiListPullComments, async (_event, owner: unknown, repo: unknown, number: unknown) => githubApiService.listReviewComments(readString(owner, 'owner', 100), readString(repo, 'repo', 100), readInteger(number, 'number', 1, 1000000)))
  ipcMain.handle(IPC.githubApiCreatePull, async (_event, owner: unknown, repo: unknown, input: unknown) => {
    if (!isRecord(input)) throw new Error('The pull request is not valid.')
    return githubApiService.createPullRequest(readString(owner, 'owner', 100), readString(repo, 'repo', 100), {
      title: readString(input.title, 'title', 300),
      body: readString(input.body ?? '', 'body', 20000, true),
      head: readString(input.head, 'head', 300),
      base: readString(input.base, 'base', 300),
      draft: input.draft === true
    })
  })
  ipcMain.handle(IPC.githubApiCreateReviewComment, async (_event, owner: unknown, repo: unknown, number: unknown, input: unknown) => {
    if (!isRecord(input)) throw new Error('The comment is not valid.')
    await githubApiService.createReviewComment(readString(owner, 'owner', 100), readString(repo, 'repo', 100), readInteger(number, 'number', 1, 1000000), {
      body: readString(input.body, 'body', 20000),
      path: readString(input.path, 'path', MAX_PATH_LENGTH),
      line: readInteger(input.line, 'line', 1, 1000000)
    })
    return { ok: true }
  })
  ipcMain.handle(IPC.githubApiSubmitReview, async (_event, owner: unknown, repo: unknown, number: unknown, event: unknown, body: unknown) => {
    const reviewEvent = event === 'APPROVE' || event === 'COMMENT' || event === 'REQUEST_CHANGES' ? event : null
    if (!reviewEvent) throw new Error('The review event is not valid.')
    await githubApiService.submitReview(readString(owner, 'owner', 100), readString(repo, 'repo', 100), readInteger(number, 'number', 1, 1000000), reviewEvent, readString(body ?? '', 'body', 20000, true))
    return { ok: true }
  })
  ipcMain.handle(IPC.githubApiListIssues, async (_event, owner: unknown, repo: unknown, filters: unknown) => {
    const record = isRecord(filters) ? filters : {}
    return githubApiService.listIssues(readString(owner, 'owner', 100), readString(repo, 'repo', 100), {
      state: record.state === 'closed' || record.state === 'all' ? record.state : 'open',
      assignee: typeof record.assignee === 'string' ? record.assignee : undefined,
      labels: Array.isArray(record.labels) ? record.labels.map((item) => readString(item, 'label', 100)) : undefined
    })
  })
  ipcMain.handle(IPC.githubApiGetIssue, async (_event, owner: unknown, repo: unknown, number: unknown) => githubApiService.getIssue(readString(owner, 'owner', 100), readString(repo, 'repo', 100), readInteger(number, 'number', 1, 1000000)))
  ipcMain.handle(IPC.githubApiCreateIssue, async (_event, owner: unknown, repo: unknown, input: unknown) => {
    if (!isRecord(input)) throw new Error('The issue is not valid.')
    return githubApiService.createIssue(readString(owner, 'owner', 100), readString(repo, 'repo', 100), {
      title: readString(input.title, 'title', 300),
      body: typeof input.body === 'string' ? input.body : undefined,
      labels: Array.isArray(input.labels) ? input.labels.map((item) => readString(item, 'label', 100)) : undefined,
      assignees: Array.isArray(input.assignees) ? input.assignees.map((item) => readString(item, 'assignee', 100)) : undefined
    })
  })
  ipcMain.handle(IPC.githubApiUpdateIssue, async (_event, owner: unknown, repo: unknown, number: unknown, input: unknown) => {
    if (!isRecord(input)) throw new Error('The issue is not valid.')
    return githubApiService.updateIssue(readString(owner, 'owner', 100), readString(repo, 'repo', 100), readInteger(number, 'number', 1, 1000000), {
      title: typeof input.title === 'string' ? input.title : undefined,
      body: typeof input.body === 'string' ? input.body : undefined,
      labels: Array.isArray(input.labels) ? input.labels.map((item) => readString(item, 'label', 100)) : undefined,
      assignees: Array.isArray(input.assignees) ? input.assignees.map((item) => readString(item, 'assignee', 100)) : undefined,
      state: input.state === 'closed' ? 'closed' : input.state === 'open' ? 'open' : undefined
    })
  })
  ipcMain.handle(IPC.githubApiListRuns, async (_event, owner: unknown, repo: unknown, branch: unknown) => githubApiService.listWorkflowRuns(readString(owner, 'owner', 100), readString(repo, 'repo', 100), typeof branch === 'string' ? branch : undefined))
  ipcMain.handle(IPC.githubApiGetRun, async (_event, owner: unknown, repo: unknown, runId: unknown) => githubApiService.getWorkflowRun(readString(owner, 'owner', 100), readString(repo, 'repo', 100), readInteger(runId, 'run id', 1, 1000000000)))
  ipcMain.handle(IPC.githubApiListJobs, async (_event, owner: unknown, repo: unknown, runId: unknown) => githubApiService.listWorkflowJobs(readString(owner, 'owner', 100), readString(repo, 'repo', 100), readInteger(runId, 'run id', 1, 1000000000)))
  ipcMain.handle(IPC.githubApiGetJobLog, async (_event, owner: unknown, repo: unknown, jobId: unknown) => githubApiService.getJobLog(readString(owner, 'owner', 100), readString(repo, 'repo', 100), readInteger(jobId, 'job id', 1, 1000000000)))

  ipcMain.handle(IPC.apiClientHttp, (_event, raw: unknown) => apiClientService.http(raw))

  ipcMain.handle(IPC.apiClientWsConnect, (event, rawUrl: unknown) => {
    const sender = event.sender
    let socketId = ''
    const closeOnDestroy = (): void => {
      apiClientService.closeSocket(socketId)
    }
    const result = apiClientService.connectSocket(rawUrl, (payload: ApiWsEvent) => {
      if (payload.type === 'close') sender.removeListener('destroyed', closeOnDestroy)
      if (!sender.isDestroyed()) sender.send(IPC.apiClientWsEvent, payload)
    })
    socketId = result.socketId
    sender.once('destroyed', closeOnDestroy)
    return result
  })

  ipcMain.handle(IPC.apiClientWsSend, (_event, rawId: unknown, rawData: unknown) => {
    apiClientService.sendSocket(readString(rawId, 'socket id', 100), rawData)
  })

  ipcMain.handle(IPC.apiClientWsClose, (_event, rawId: unknown) => {
    apiClientService.closeSocket(readString(rawId, 'socket id', 100))
  })

  ipcMain.handle(IPC.hardwareDetect, async () => hardwareService.detect())
  ipcMain.handle(IPC.toolsDetect, async () => toolsService.detect())
  ipcMain.handle(IPC.securityScan, async () => {
    const root = projectFiles.rootPath
    if (!root) throw new Error('Open a folder first.')
    return securityService.scanWorkspace(root)
  })
  ipcMain.handle(IPC.securityAudit, async () => {
    const root = projectFiles.rootPath
    if (!root) throw new Error('Open a folder first.')
    return securityService.audit(root)
  })
  ipcMain.handle(IPC.securityLicenses, async () => {
    const root = projectFiles.rootPath
    if (!root) throw new Error('Open a folder first.')
    return securityService.licenses(root)
  })
  ipcMain.handle(IPC.processMetrics, async () => ({ ramBytes: process.memoryUsage().rss, cpuPercent: process.cpuUsage().user / 1000000 }))
  ipcMain.handle(IPC.checkpointList, async () => {
    const workspace = projectFiles.rootPath
    if (!workspace) throw new Error('Open a folder first.')
    return checkpointService.list(workspace)
  })
  ipcMain.handle(IPC.checkpointCreate, async (_event, _workspace: unknown, label: unknown, files: unknown) => {
    const workspace = projectFiles.rootPath
    if (!workspace) throw new Error('Open a folder first.')
    return checkpointService.create(workspace, String(label ?? ''), Array.isArray(files) ? files.map(String) : [])
  })
  ipcMain.handle(IPC.checkpointRestore, async (_event, _workspace: unknown, checkpointId: unknown, files: unknown) => {
    const workspace = projectFiles.rootPath
    if (!workspace) throw new Error('Open a folder first.')
    return checkpointService.restore(workspace, String(checkpointId ?? ''), Array.isArray(files) ? files.map(String) : [])
  })
  ipcMain.handle(IPC.checkpointRead, async (_event, _workspace: unknown, checkpointId: unknown, file: unknown) => {
    const workspace = projectFiles.rootPath
    if (!workspace) throw new Error('Open a folder first.')
    return checkpointService.read(workspace, String(checkpointId ?? ''), String(file ?? ''))
  })

  ipcMain.handle(IPC.previewStart, async (event, rawCommand: unknown, rawCwd: unknown) => {
    if (typeof rawCommand !== 'string') throw new Error('The preview command is not valid.')
    const cwd = resolvePreviewWorkspace(projectFiles.rootPath, rawCwd)
    await previewService.start(rawCommand, cwd, (previewEvent) => {
      if (!event.sender.isDestroyed()) event.sender.send(IPC.previewEvent, previewEvent)
    })
    return { ok: true }
  })
  ipcMain.handle(IPC.previewStop, async () => {
    await previewService.stop()
    return { ok: true }
  })
  ipcMain.handle(IPC.previewScreenshot, async (_event, rawBase64: unknown, rawCwd: unknown) => {
    if (typeof rawBase64 !== 'string' || rawBase64.length === 0) throw new Error('The screenshot data is not valid.')
    const cwd = resolvePreviewWorkspace(projectFiles.rootPath, rawCwd)
    const path = await previewService.saveScreenshot(rawBase64, cwd)
    return { path }
  })

  ipcMain.handle(IPC.debugStart, async (event, raw: unknown) => {
    if (!isRecord(raw)) throw new Error('The debug request is not valid.')
    const language = (raw.language === 'python' ? 'python' : 'node') as 'node' | 'python'
    const request = {
      language,
      program: typeof raw.program === 'string' ? raw.program : null,
      args: Array.isArray(raw.args) ? raw.args.filter((item): item is string => typeof item === 'string') : [],
      cwd: typeof raw.cwd === 'string' ? raw.cwd : null
    }
    await debugService.start(request, (debugEvent) => {
      if (!event.sender.isDestroyed()) event.sender.send(IPC.debugEvent, debugEvent)
    })
    return { ok: true }
  })
  ipcMain.handle(IPC.debugPause, async () => { await debugService.pause(); return { ok: true } })
  ipcMain.handle(IPC.debugContinue, async () => { await debugService.continue(); return { ok: true } })
  ipcMain.handle(IPC.debugStepOver, async () => { await debugService.stepOver(); return { ok: true } })
  ipcMain.handle(IPC.debugStepInto, async () => { await debugService.stepInto(); return { ok: true } })
  ipcMain.handle(IPC.debugStepOut, async () => { await debugService.stepOut(); return { ok: true } })
  ipcMain.handle(IPC.debugStop, async () => { await debugService.stop(); return { ok: true } })
  ipcMain.handle(IPC.debugSetBreakpoints, async (_event, rawPath: unknown, rawLines: unknown) => {
    if (typeof rawPath !== 'string') throw new Error('The breakpoint path is not valid.')
    if (!Array.isArray(rawLines)) throw new Error('The breakpoint lines are not valid.')
    const lines = rawLines.filter((item): item is number => typeof item === 'number' && Number.isInteger(item))
    await debugService.setBreakpoints(rawPath, lines)
    return { ok: true }
  })
  ipcMain.handle(IPC.debugEvaluate, async (_event, rawExpression: unknown, rawFrameId: unknown) => {
    if (typeof rawExpression !== 'string' || rawExpression.length === 0) throw new Error('The expression is not valid.')
    const frameId = typeof rawFrameId === 'string' ? rawFrameId : undefined
    return { result: await debugService.evaluate(rawExpression, frameId) }
  })

  ipcMain.handle(IPC.testDiscover, async () => testService.discover())
  ipcMain.handle(IPC.testRunAll, async () => testService.runAll())
  ipcMain.handle(IPC.testRunFile, async (_event, rawPath: unknown) => {
    if (typeof rawPath !== 'string' || rawPath.length === 0) throw new Error('The test file is not valid.')
    return testService.runFile(rawPath)
  })
  ipcMain.handle(IPC.testRunOne, async (_event, rawName: unknown) => {
    if (typeof rawName !== 'string' || rawName.length === 0) throw new Error('The test name is not valid.')
    return testService.runOne(rawName)
  })
  ipcMain.handle(IPC.testCoverage, async () => testService.coverage())

  return () => {
    for (const chat of activeChats.values()) chat.controller.abort()
    activeChats.clear()
    for (const chat of activeAICoding.values()) chat.controller.abort()
    activeAICoding.clear()
    for (const controller of activeAgents.values()) controller.abort()
    activeAgents.clear()
    busySenders.clear()
    senderTerminals.clear()
    githubAuth.dispose()
    terminalService.killAll()
    lspManager.stopAll()
    void debugService.stop()
    void previewService.stop()
    sqliteService.dispose()
    apiClientService.dispose()
    projectFiles.close()

    for (const channel of [
      IPC.appInfo,
      IPC.appOpenExternal,
      IPC.clipboardWriteText,
      IPC.settingsGet,
      IPC.settingsSave,
      IPC.modelsDetect,
      IPC.modelsPull,
      IPC.modelsPullCancel,
      IPC.modelsDelete,
      IPC.modelsPullEvent,
      IPC.workspaceLoad,
      IPC.workspaceSave,
      IPC.chatStart,
      IPC.chatCancel,
      IPC.projectOpenDialog,
      IPC.projectOpen,
      IPC.projectClose,
      IPC.projectList,
      IPC.projectReadFile,
      IPC.projectWriteFile,
      IPC.projectCreateFile,
      IPC.projectCreateFolder,
      IPC.projectRename,
      IPC.projectDelete,
      IPC.projectSearchFiles,
      IPC.editorSessionLoad,
      IPC.editorSessionSave,
      IPC.githubStatus,
      IPC.githubStartDevice,
      IPC.githubPollDevice,
      IPC.githubCancelDevice,
      IPC.githubSignOut,
      IPC.gitSnapshot,
      IPC.gitHistory,
      IPC.gitDiff,
      IPC.gitStage,
      IPC.gitUnstage,
      IPC.gitStageAll,
      IPC.gitUnstageAll,
      IPC.gitCommit,
      IPC.gitCommitAndPush,
      IPC.gitPush,
      IPC.gitPull,
      IPC.gitSync,
      IPC.gitFetch,
      IPC.gitAbortMerge,
      IPC.gitCreateBranch,
      IPC.gitSwitchBranch,
      IPC.gitStashPush,
      IPC.gitStashList,
      IPC.gitStashPop,
      IPC.gitStashDrop,
      IPC.gitCherryPick,
      IPC.gitBranchCompare,
      IPC.gitConflictVersions,
      IPC.gitResolveConflict,
      IPC.gitContinueMerge,
      IPC.gitInit,
      IPC.gitSetRemote,
      IPC.gitChooseCloneTarget,
      IPC.gitClone,
      IPC.projectPreviewWrite,
      IPC.projectApplyWrite,
      IPC.searchProject,
      IPC.searchReplaceAll,
      IPC.searchReplaceOne,
      IPC.terminalCreate,
      IPC.terminalWrite,
      IPC.terminalKill,
      IPC.terminalRunCommands,
      IPC.packagesList,
      IPC.packagesRun,
      IPC.apiKeysGet,
      IPC.apiKeysSave,
      IPC.apiKeysRemove,
      IPC.apiKeysVerify,
      IPC.cloudModelsList,
      IPC.autocompleteComplete,
      IPC.autocompleteCancel,
      IPC.agentRun,
      IPC.agentCancel,
      IPC.agentApply,
      IPC.agentUndo,
      IPC.extensionsList,
      IPC.extensionsSetEnabled,
      IPC.extensionsReload,
      IPC.extensionsOpenFolder,
      IPC.extensionsRunCommand,
      IPC.deployGet,
      IPC.deploySave,
      IPC.deployRemove,
      IPC.deployVerify,
      IPC.deployRun,
      IPC.apiClientHttp,
      IPC.apiClientWsConnect,
      IPC.apiClientWsSend,
      IPC.apiClientWsClose
    ]) {
      ipcMain.removeHandler(channel)
    }
  }
}
