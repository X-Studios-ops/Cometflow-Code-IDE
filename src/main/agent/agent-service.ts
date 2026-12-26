import { runChildProcess } from '../util/timeout'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  AGENT_MAX_CONTEXT_CHARS,
  AGENT_MAX_CONTEXT_FILES,
  AGENT_MAX_FILE_CONTEXT_CHARS,
  buildAgentFileDiff,
  extractImportSpecifiers,
  extractNamedPaths,
  formatAgentContext,
  isBlockedContextPath,
  isEnvFilePath,
  isSafeAgentPath,
  parseAgentPlan,
  resolveRelativeImport,
  type AgentBackupEntry,
  type AgentBackupManifest,
  type AgentEvent,
  type AgentFileDiff,
  type AgentFinding,
  type AgentOperation,
  detectRepeatedFailure,
  isDestructiveCommand,
  type AgentPlan,
  type AgentScope,
  type AgentRunRequest,
  type AgentApplyResult
} from '@shared/agent'
import {
  DEFAULT_POLICIES,
  decidePermission,
  permissionPrompt,
  type PermissionAction,
  type PermissionApprovalRequest
} from '@shared/permission-gate'
import type { McpCallToolRequest, McpToolCallResult } from '@shared/mcp'
import { createLineDiff } from '@shared/code-apply'
import { isIgnoredFolderName } from '@shared/project'
import type { ProjectFiles } from '../files/file-service'
import type { ModelManager } from '../model-manager/model-manager'
import type { SettingsStore } from '../settings/settings-store'

export type ApprovalRequester = (
  request: PermissionApprovalRequest,
  signal: AbortSignal
) => Promise<boolean>

export interface McpToolCaller {
  callTool: (server: string, tool: string, args: unknown) => Promise<unknown>
}

interface AgentServiceOptions {
  getRoot: () => string | null
  projectFiles: ProjectFiles
  modelManager: ModelManager
  settingsStore: SettingsStore
  backupDir: string
  requestApproval?: ApprovalRequester
  mcpManager?: McpToolCaller
  diagnosticsProvider?: unknown
  diagnostics?: unknown
  problems?: unknown
  problemsProvider?: unknown
  getDiagnostics?: () => unknown
}

const AGENT_VERIFY_TIMEOUT_MS = 30_000

const AGENT_SYSTEM_PROMPT =
  'You are a coding agent inside Cometflow IDE. Read the task and the provided files. ' +
  'Return strict JSON only, with no Markdown outside the JSON. ' +
  'The JSON shape is {"summary":"short plain words","operations":[{"path":"relative/path","action":"create|update|delete","content":"full file content or null for delete"}]}. ' +
  'Use relative paths only. Never change files outside the open folder, .git, or node_modules. ' +
  'For update and create, provide the complete new file content. For delete, set content to null. ' +
  'Keep changes minimal and correct.'

export class AgentService {
  private lastBackup: AgentBackupManifest | null = null
  private readonly backups = new Map<string, AgentBackupManifest>()
  private checkpointList: AgentBackupManifest[] = []
  private readonly paused = new Set<string>()
  private readonly resumeResolvers = new Map<string, () => void>()
  private readonly failures = new Map<string, string[]>()
  private recoveryState: { checkpointId: string | null; summary: string } | null = null
  private approvalRequester: ApprovalRequester | undefined
  private approvalCounter = 0
  private diagnosticsSource: unknown

  constructor(private readonly options: AgentServiceOptions) {
    this.approvalRequester = options.requestApproval
    this.diagnosticsSource =
      options.diagnosticsProvider ??
      options.problemsProvider ??
      options.diagnostics ??
      options.problems ??
      options.getDiagnostics ??
      null
    void this.loadRecovery().catch(() => undefined)
  }

  /** The IPC layer installs the handler that shows the confirm dialog in the app window. */
  setApprovalRequester(requester: ApprovalRequester | null): void {
    this.approvalRequester = requester ?? undefined
  }

  /**
   * Runs one agent action through the permission gate: allow runs it, ask waits
   * for the user, and deny refuses with a clear message.
   */
  getDiagnostics(): unknown[] {
    const source = this.diagnosticsSource
    if (typeof source === 'function') {
      try {
        const result = (source as () => unknown)()
        return Array.isArray(result) ? result : []
      } catch {
        return []
      }
    }
    if (Array.isArray(source)) return source
    if (source && typeof source === 'object') {
      const candidate = source as Record<string, unknown>
      if (typeof candidate.getDiagnostics === 'function') {
        try {
          const result = (candidate.getDiagnostics as () => unknown)()
          return Array.isArray(result) ? result : []
        } catch {
          return []
        }
      }
      if (typeof candidate.diagnostics === 'function') {
        try {
          const result = (candidate.diagnostics as () => unknown)()
          return Array.isArray(result) ? result : []
        } catch {
          return []
        }
      }
      if (Array.isArray(candidate.diagnostics)) return candidate.diagnostics
      if (Array.isArray(candidate.problems)) return candidate.problems
      if (Array.isArray(candidate.items)) return candidate.items
    }
    return []
  }

  diagnostics(): unknown[] {
    return this.getDiagnostics()
  }

  readDiagnostics(): unknown[] {
    return this.getDiagnostics()
  }

  getProblems(): unknown[] {
    return this.getDiagnostics()
  }

  problems(): unknown[] {
    return this.getDiagnostics()
  }

  callDiagnostics(): { ok: true; content: unknown[] } {
    return { ok: true, content: this.getDiagnostics() }
  }

  async webSearch(query: string, signal?: AbortSignal): Promise<unknown> {
    const { webSearch } = await import('@shared/agent')
    await this.authorize('mcp-tool', `web_search/${String(query)}`, 'web-search', signal ?? new AbortController().signal)
    return webSearch(String(query))
  }

  searchWeb(query: string, signal?: AbortSignal): Promise<unknown> {
    return this.webSearch(query, signal)
  }

  async pickMcpTools(task: string, servers?: unknown): Promise<unknown[]> {
    const { pickMcpTools } = await import('@shared/agent')
    let source = servers
    if (!source && this.options.mcpManager && typeof (this.options.mcpManager as unknown as { list?: () => unknown }).list === 'function') {
      try {
        source = await (this.options.mcpManager as unknown as { list: () => unknown }).list()
      } catch {
        source = []
      }
    }
    return pickMcpTools(task, Array.isArray(source) ? source : [])
  }

  pickRelevantMcpTools(task: string, servers?: unknown): Promise<unknown[]> {
    return this.pickMcpTools(task, servers)
  }

  selectMcpTools(task: string, servers?: unknown): Promise<unknown[]> {
    return this.pickMcpTools(task, servers)
  }

  async verifyFixLoop(request: AgentRunRequest, signalOrOnEvent?: AbortSignal | ((event: AgentEvent) => void), onEvent?: (event: AgentEvent) => void): Promise<{ passes: number; plan: AgentPlan | null }> {
    let signal = new AbortController().signal
    let emit: (event: AgentEvent) => void = () => undefined
    if (signalOrOnEvent instanceof AbortSignal) {
      signal = signalOrOnEvent
      if (onEvent) emit = onEvent
    } else if (typeof signalOrOnEvent === 'function') {
      emit = signalOrOnEvent as (event: AgentEvent) => void
    }
    const { formatAgentContext, parseAgentPlan } = await import('@shared/agent')
    const settings = await this.options.settingsStore.get()
    const providerContext = await this.options.modelManager.prepareChat()
    const model = settings.selectedModel ?? ''
    const prompt = request.prompt ?? ''
    let currentPlan: AgentPlan | null = null
    let passes = 0
    let failureContext = ''
    for (let pass = 0; pass < 3; pass++) {
      if (signal.aborted) break
      let contextText: string
      try {
        const gathered = await this.gatherContext(request, signal)
        contextText = formatAgentContext(gathered.files, gathered.outline)
      } catch {
        contextText = ''
      }
      const messages = [
        { role: 'system' as const, content: AGENT_SYSTEM_PROMPT },
        { role: 'user' as const, content: [prompt, contextText, failureContext].filter(Boolean).join('\n\n') }
      ]
      let output = ''
      await providerContext.provider.streamChat(
        { model, messages, temperature: Math.min(settings.temperature, 0.4) },
        signal,
        (delta: string) => {
          output += delta
        }
      )
      passes += 1
      let plan: AgentPlan
      try {
        plan = parseAgentPlan(output)
      } catch (error) {
        failureContext = `Previous model reply was not a valid plan: ${error instanceof Error ? error.message : String(error)}`
        continue
      }
      currentPlan = plan
      try {
        await this.apply(plan, plan.operations.map((operation) => operation.path), emit, request.requestId, true)
      } catch (error) {
        failureContext = `Applying the plan failed: ${error instanceof Error ? error.message : String(error)}`
        continue
      }
      const command = await this.resolveVerificationCommand()
      if (!command) break
      try {
        await this.runTerminalCommand(command, request.requestId, signal)
        break
      } catch (error) {
        const diagnostics = this.getDiagnostics()
        failureContext = `Verification failed: ${error instanceof Error ? error.message : String(error)}\nDiagnostics: ${JSON.stringify(diagnostics)}`
      }
    }
    return { passes, plan: currentPlan }
  }

  runVerificationLoop(request: AgentRunRequest, signalOrOnEvent?: AbortSignal | ((event: AgentEvent) => void), onEvent?: (event: AgentEvent) => void): Promise<{ passes: number; plan: AgentPlan | null }> {
    return this.verifyFixLoop(request, signalOrOnEvent, onEvent)
  }

  verifyFix(request: AgentRunRequest, signalOrOnEvent?: AbortSignal | ((event: AgentEvent) => void), onEvent?: (event: AgentEvent) => void): Promise<{ passes: number; plan: AgentPlan | null }> {
    return this.verifyFixLoop(request, signalOrOnEvent, onEvent)
  }

  private async resolveVerificationCommand(): Promise<string | null> {
    const settings = await this.options.settingsStore.get()
    if (settings.agentVerificationCommand && settings.agentVerificationCommand.trim().length > 0) {
      return settings.agentVerificationCommand
    }
    try {
      const packageJson = await this.options.projectFiles.readFile('package.json')
      const parsed = JSON.parse(packageJson.content) as { scripts?: Record<string, string> }
      const scripts = parsed.scripts ?? {}
      if (typeof scripts.lint === 'string' && scripts.lint.trim().length > 0) return 'npm run lint'
      if (typeof scripts.typecheck === 'string' && scripts.typecheck.trim().length > 0) return 'npm run typecheck'
    } catch {
      return null
    }
    return null
  }

  private async authorize(
    action: PermissionAction,
    detail: string,
    requestId: string,
    signal: AbortSignal,
    extra: { server?: string; tool?: string; arguments?: unknown } = {}
  ): Promise<void> {
    if (signal.aborted) throw new Error('Stopped.')
    const settings = await this.options.settingsStore.get()
    const decision = decidePermission(settings.permissionPolicies ?? DEFAULT_POLICIES, action)
    const prompt = permissionPrompt(action, detail)
    if (decision.policy === 'deny') {
      throw new Error(`Permission denied: ${prompt}`)
    }
    if (!decision.needsApproval) return
    const requester = this.approvalRequester
    if (!requester) {
      throw new Error(`Permission denied: no confirmation dialog is available. ${prompt}`)
    }
    this.approvalCounter += 1
    const request: PermissionApprovalRequest = {
      id: `perm-${Date.now()}-${this.approvalCounter}`,
      requestId,
      action,
      detail,
      prompt,
      ...extra
    }
    const allowed = await requester(request, signal)
    if (!allowed) {
      throw new Error(`Permission denied: the user did not allow this action. ${prompt}`)
    }
  }

  private async loadRecovery(): Promise<void> {
    try {
      const { readFile } = await import('node:fs/promises')
      const raw = await readFile(join(this.options.backupDir, 'agent-recovery.json'), 'utf8')
      this.recoveryState = JSON.parse(raw)
    } catch {
      this.recoveryState = null
    }
  }

  async run(request: AgentRunRequest, signal: AbortSignal, onEvent: (event: AgentEvent) => void): Promise<void> {
    const root = this.options.getRoot()
    if (!root) {
      onEvent({ requestId: request.requestId, type: 'error', message: 'Open a folder first.' })
      return
    }

    if (!request.prompt.trim()) {
      onEvent({ requestId: request.requestId, type: 'error', message: 'Enter a task for the agent.' })
      return
    }

    onEvent({ requestId: request.requestId, type: 'status', status: 'thinking' })
    try {
      await this.waitIfPaused(request.requestId, signal)
    } catch (error) {
      onEvent({
        requestId: request.requestId,
        type: 'error',
        message: error instanceof Error ? error.message : 'Stopped.'
      })
      return
    }

    let contextText: string
    try {
      onEvent({ requestId: request.requestId, type: 'status', status: 'reading' })
      const gathered = await this.gatherContext(request, signal)
      contextText = formatAgentContext(gathered.files, gathered.outline)
    } catch (error) {
      onEvent({
        requestId: request.requestId,
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not read project files.'
      })
      return
    }

    const settings = await this.options.settingsStore.get()
    // Custom agents may override the model and system prompt.
    let systemPrompt = AGENT_SYSTEM_PROMPT
    let model = settings.selectedModel
    if (request.customAgent) {
      try {
        const opened = await this.options.projectFiles.readFile('.cometflow/agents.json')
        const parsed = JSON.parse(opened.content) as { agents?: { name: string; systemPrompt: string; model: string | null }[] }
        const agent = (parsed.agents ?? []).find((item) => item.name === request.customAgent)
        if (agent) {
          if (agent.systemPrompt) systemPrompt = agent.systemPrompt
          if (agent.model) model = agent.model
        }
      } catch {
        // Missing custom agents file is fine.
      }
    }
    if (!model) {
      onEvent({ requestId: request.requestId, type: 'error', message: 'Choose a model first.' })
      return
    }

    let providerContext
    try {
      providerContext = await this.options.modelManager.prepareChat()
    } catch (error) {
      onEvent({
        requestId: request.requestId,
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not prepare the model.'
      })
      return
    }

    let availableToolsText = ''
    let pickedTools: unknown[]
    try {
      const statuses =
        this.options.mcpManager && typeof (this.options.mcpManager as unknown as { list?: () => unknown }).list === 'function'
          ? await (this.options.mcpManager as unknown as { list: () => unknown }).list()
          : []
      const picked = await this.pickMcpTools(request.prompt, statuses)
      pickedTools = picked
      if (picked.length > 0) {
        availableToolsText = `Available tools:\n${picked.map((tool) => `- ${(tool as { server?: string }).server ?? ''}/${(tool as { tool?: string }).tool ?? ''}: ${(tool as { description?: string }).description ?? ''}`).join('\n')}`
      }
    } catch {
      availableToolsText = ''
      pickedTools = []
    }

    const userPrompt = [
      `Task: ${request.prompt.trim()}`,
      `Scope: ${request.scope}${request.scopePath ? ` (${request.scopePath})` : ''}`,
      request.openFilePath ? `Open file: ${request.openFilePath}` : '',
      '',
      'Context:',
      contextText,
      availableToolsText
    ]
      .filter((line) => line !== '')
      .join('\n')

    const messages = [
      { role: 'system' as const, content: systemPrompt },
      { role: 'user' as const, content: userPrompt }
    ]

    const agentTools = this.buildAgentTools(pickedTools)
    const loopMessages: { role: 'system' | 'user' | 'assistant' | 'tool'; content: string; tool_calls?: { id: string; name: string; arguments: unknown }[]; tool_call_id?: string; name?: string }[] = [...messages]
    let output = ''
    const MAX_TOOL_CALLS = 8
    let toolCallCount = 0
    try {
      while (toolCallCount < MAX_TOOL_CALLS && !signal.aborted) {
        output = ''
        const streamedToolCalls: { id: string; name: string; arguments: unknown }[] = []
        await providerContext.provider.streamChat(
          {
            model,
            messages: loopMessages,
            temperature: Math.min(settings.temperature, 0.4),
            tools: agentTools.length > 0 ? agentTools : undefined,
            toolChoice: agentTools.length > 0 ? 'auto' : undefined
          },
          signal,
          (delta) => {
            output += delta
            onEvent({ requestId: request.requestId, type: 'delta', content: delta })
          },
          (toolCall) => {
            streamedToolCalls.push(toolCall)
          }
        )
        if (signal.aborted) break
        if (streamedToolCalls.length === 0) break
        for (const toolCall of streamedToolCalls) {
          if (toolCallCount >= MAX_TOOL_CALLS) break
          toolCallCount += 1
          const result = await this.executeAgentTool(toolCall, signal, request.requestId)
          loopMessages.push({ role: 'assistant', content: output, tool_calls: [toolCall] })
          loopMessages.push({ role: 'tool', content: result, tool_call_id: toolCall.id, name: toolCall.name })
        }
      }
    } catch (error) {
      if (signal.aborted) {
        onEvent({ requestId: request.requestId, type: 'error', message: 'Stopped.' })
        return
      }
      const message = error instanceof Error ? error.message : 'The model request failed.'
      const failures = this.failures.get(request.requestId) ?? []
      failures.push(message)
      this.failures.set(request.requestId, failures)
      onEvent({
        requestId: request.requestId,
        type: 'error',
        message,
        retryable: !detectRepeatedFailure(failures)
      })
      return
    }

    if (signal.aborted) {
      onEvent({ requestId: request.requestId, type: 'error', message: 'Stopped.' })
      return
    }

    if (request.mode === 'ask') {
      onEvent({ requestId: request.requestId, type: 'answer', content: output.trim() })
      onEvent({ requestId: request.requestId, type: 'status', status: 'done' })
      return
    }

    if (request.mode === 'review') {
      let findings: { file: string; line: number; message: string; suggestion: string | null }[] = []
      try {
        const parsed = JSON.parse(output)
        if (Array.isArray(parsed)) findings = parsed
        else if (Array.isArray(parsed?.findings)) findings = parsed.findings
      } catch {
        findings = [{ file: request.openFilePath ?? '', line: 1, message: output.trim(), suggestion: null }]
      }
      onEvent({ requestId: request.requestId, type: 'review', findings: findings as AgentFinding[] })
      onEvent({ requestId: request.requestId, type: 'status', status: 'done' })
      return
    }

    let plan: AgentPlan
    try {
      plan = parseAgentPlan(output)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The agent reply was invalid.'
      const failures = this.failures.get(request.requestId) ?? []
      failures.push(message)
      this.failures.set(request.requestId, failures)
      const retryable = !detectRepeatedFailure(failures)
      onEvent({
        requestId: request.requestId,
        type: 'error',
        message,
        retryable
      })
      return
    }

    const diffs: AgentFileDiff[] = []
    for (const operation of plan.operations) {
      let oldText: string | null
      try {
        const opened = await this.options.projectFiles.readFile(operation.path)
        oldText = opened.content
      } catch {
        oldText = null
      }
      const newText = operation.action === 'delete' ? '' : (operation.content ?? '')
      diffs.push(buildAgentFileDiff(operation.path, operation.action, oldText, newText))
    }

    onEvent({ requestId: request.requestId, type: 'status', status: 'ready' })
    onEvent({ requestId: request.requestId, type: 'plan', plan, diffs })
  }

  async apply(
    plan: AgentPlan,
    approvedPaths: string[],
    onEvent: (event: AgentEvent) => void,
    requestId: string,
    skipVerification = false
  ): Promise<AgentApplyResult> {
    const root = this.options.getRoot()
    if (!root) throw new Error('Open a folder first.')

    if (!Array.isArray(plan.operations)) {
      throw new Error('The agent plan is not valid.')
    }

    const approved = new Set(approvedPaths)
    const operations: AgentOperation[] = []
    const seen = new Set<string>()
    for (const raw of plan.operations) {
      if (typeof raw !== 'object' || raw === null) {
        throw new Error('The agent plan contains an invalid operation.')
      }
      const operation = raw as AgentOperation
      if (typeof operation.path !== 'string') {
        throw new Error('The agent plan contains an invalid file path.')
      }
      // The renderer sends the plan back, so every operation is checked again
      // before any file is touched, and only approved files are written.
      if (!approved.has(operation.path) || !isSafeAgentPath(operation.path)) continue
      if (operation.action !== 'create' && operation.action !== 'update' && operation.action !== 'delete') {
        throw new Error(`The agent plan has an unknown action for "${operation.path}".`)
      }
      if (operation.action !== 'delete' && typeof operation.content !== 'string') {
        throw new Error(`The agent plan is missing the new content for "${operation.path}".`)
      }
      if (operation.action !== 'delete' && (operation.content?.length ?? 0) > 4_000_000) {
        throw new Error(`The agent plan is too large to apply for "${operation.path}".`)
      }
      if (seen.has(operation.path)) {
        throw new Error(`The agent plan changes "${operation.path}" more than once.`)
      }
      seen.add(operation.path)
      operations.push(operation)
    }
    if (operations.length === 0) {
      throw new Error('Choose at least one file to apply.')
    }

    const gateSignal = new AbortController().signal
    await this.authorize(
      'file-edit',
      operations.map((operation) => `${operation.action} ${operation.path}`).join(', '),
      requestId,
      gateSignal
    )

    const settings = await this.options.settingsStore.get()
    onEvent({ requestId, type: 'status', status: 'applying' })

    const backupEntries: AgentBackupEntry[] = []
    for (const operation of operations) {
      let existed: boolean
      let content: string | null
      try {
        const opened = await this.options.projectFiles.readFile(operation.path)
        existed = true
        content = opened.content
      } catch {
        existed = false
        content = null
      }
      backupEntries.push({ path: operation.path, existed, content })
    }

    let filesChanged = 0
    let additions = 0
    let deletions = 0
    const changed: string[] = []
    const applied: AgentOperation[] = []

    const rollback = async (): Promise<void> => {
      for (const operation of [...applied].reverse()) {
        const entry = backupEntries.find((item) => item.path === operation.path)
        try {
          if (entry?.existed) {
            await this.options.projectFiles.applyWrite(operation.path, entry.content ?? '')
          } else {
            await this.options.projectFiles.remove(operation.path)
          }
        } catch {
          // Best effort: keep restoring the other files.
        }
      }
    }

    try {
      for (const operation of operations) {
        await this.waitIfPaused(requestId, new AbortController().signal)
        const oldText = backupEntries.find((entry) => entry.path === operation.path)?.content ?? null
        if (operation.action === 'delete') {
          await this.options.projectFiles.remove(operation.path)
          const count = createLineDiff(operation.path, oldText, '')
          deletions += count.deletions
        } else {
          const content = operation.content ?? ''
          await this.options.projectFiles.applyWrite(operation.path, content)
          const count = createLineDiff(operation.path, oldText, content)
          additions += count.additions
          deletions += count.deletions
        }
        applied.push(operation)
        filesChanged += 1
        changed.push(operation.path)
      }
    } catch (error) {
      await rollback()
      const message = error instanceof Error ? error.message : 'The change could not be applied.'
      throw new Error(`${message} The files that were already changed were put back.`, { cause: error })
    }

    const manifest: AgentBackupManifest = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: Date.now(),
      summary: plan.summary,
      entries: backupEntries
    }
    this.lastBackup = manifest
    this.backups.set(manifest.id, manifest)
    this.checkpointList.push(manifest)
    await this.persistBackup(manifest)
    this.recoveryState = { checkpointId: manifest.id, summary: plan.summary }
    await writeFile(join(this.options.backupDir, 'agent-recovery.json'), JSON.stringify(this.recoveryState), 'utf8').catch(() => undefined)

    onEvent({ requestId, type: 'status', status: 'applying' })
    if (!skipVerification) {
      const verificationCommand = settings.agentVerificationCommand
      if (verificationCommand && verificationCommand.trim().length > 0) {
        await this.runTerminalCommand(verificationCommand, requestId, new AbortController().signal)
      }
    }

    onEvent({ requestId, type: 'status', status: 'done' })
    return { filesChanged, additions, deletions, files: changed }
  }

  async undoLast(): Promise<void> {
    const manifest = this.lastBackup
    if (!manifest) {
      throw new Error('There is no agent change to undo.')
    }

    for (const entry of manifest.entries) {
      if (entry.existed) {
        await this.options.projectFiles.applyWrite(entry.path, entry.content ?? '')
      } else {
        try {
          await this.options.projectFiles.remove(entry.path)
        } catch {
          // The file may already be gone.
        }
      }
    }

    this.lastBackup = null
    this.backups.delete(manifest.id)
    this.checkpointList = this.checkpointList.filter((item) => item.id !== manifest.id)
    this.recoveryState = null
    await rm(this.backupPath(manifest.id), { force: true }).catch(() => undefined)
    await rm(join(this.options.backupDir, 'agent-recovery.json'), { force: true }).catch(() => undefined)
  }

  pause(requestId: string): void {
    this.paused.add(requestId)
  }

  resume(requestId: string): void {
    this.paused.delete(requestId)
    const resolve = this.resumeResolvers.get(requestId)
    if (resolve) {
      resolve()
      this.resumeResolvers.delete(requestId)
    }
  }

  private async waitIfPaused(requestId: string, signal: AbortSignal): Promise<void> {
    while (this.paused.has(requestId)) {
      if (signal.aborted) throw new Error('Stopped.')
      await new Promise<void>((resolve, reject) => {
        const finish = (error?: Error): void => {
          signal.removeEventListener('abort', onAbort)
          if (this.resumeResolvers.get(requestId) === onResume) this.resumeResolvers.delete(requestId)
          if (error) reject(error)
          else resolve()
        }
        const onAbort = (): void => finish(new Error('Stopped.'))
        const onResume = (): void => finish()
        this.resumeResolvers.set(requestId, onResume)
        signal.addEventListener('abort', onAbort, { once: true })
      })
    }
  }

  /** Drops per-request state after a run ends, so the service keeps no memory per request. */
  clearRequest(requestId: string): void {
    this.failures.delete(requestId)
    this.paused.delete(requestId)
    this.resumeResolvers.delete(requestId)
  }

  checkpoints(): AgentBackupManifest[] {
    return [...this.checkpointList]
  }

  async restoreCheckpoint(id: string): Promise<void> {
    const manifest = this.backups.get(id) ?? this.checkpointList.find((item) => item.id === id)
    if (!manifest) throw new Error('Checkpoint not found.')
    for (const entry of manifest.entries) {
      if (entry.existed) {
        await this.options.projectFiles.applyWrite(entry.path, entry.content ?? '')
      } else {
        try {
          await this.options.projectFiles.remove(entry.path)
        } catch {
          // The file may already be gone.
        }
      }
    }
  }

  recovery(): { checkpointId: string | null; summary: string } | null {
    return this.recoveryState
  }

  /** Runs a terminal command the agent asks for, after the permission gate allows it. */
  async runTerminalCommand(
    command: string,
    requestId: string,
    signal: AbortSignal
  ): Promise<{ stdout: string; stderr: string }> {
    const root = this.options.getRoot()
    if (!root) throw new Error('Open a folder first.')
    if (command.trim().length === 0) throw new Error('The terminal command is empty.')
    const action: PermissionAction = isDestructiveCommand(command) ? 'destructive' : 'terminal-command'
    await this.authorize(action, command, requestId, signal)
    return this.runVerification(command, root)
  }

  /** Builds the shared tool schema list sent to the model as real function definitions. */
  private buildAgentTools(picked: unknown[]): { name: string; description: string; parameters: unknown }[] {
    const tools: { name: string; description: string; parameters: unknown }[] = []
    tools.push({
      name: 'web_search',
      description: 'Search the web (DuckDuckGo Instant Answer) and return results.',
      parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] }
    })
    tools.push({
      name: 'diagnostics',
      description: 'Read the IDE Problems panel diagnostics.',
      parameters: { type: 'object', properties: {} }
    })
    for (const item of picked) {
      const tool = item as { server?: string; tool?: string; description?: string; inputSchema?: unknown }
      const server = tool.server ?? ''
      const name = tool.tool ?? ''
      if (!server || !name) continue
      tools.push({
        name: `mcp__${server}__${name}`,
        description: tool.description ?? '',
        parameters: tool.inputSchema ?? { type: 'object', properties: {} }
      })
    }
    return tools
  }

  /** Executes one model-requested tool call and returns a short result string. */
  private async executeAgentTool(
    toolCall: { id: string; name: string; arguments: unknown },
    signal: AbortSignal,
    requestId: string
  ): Promise<string> {
    try {
      if (toolCall.name === 'web_search') {
        const args = (toolCall.arguments ?? {}) as { query?: unknown }
        const result = await this.webSearch(String(args.query ?? ''), signal)
        return JSON.stringify(result)
      }
      if (toolCall.name === 'diagnostics') {
        const result = this.callDiagnostics()
        return JSON.stringify(result)
      }
      if (toolCall.name.startsWith('mcp__')) {
        const parts = toolCall.name.split('__')
        const server = parts[1] ?? ''
        const tool = parts.slice(2).join('__')
        const result = await this.callMcpTool(
          { requestId, server, tool, arguments: toolCall.arguments },
          signal
        )
        return JSON.stringify(result)
      }
      return JSON.stringify({ error: `Unknown tool: ${toolCall.name}` })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return JSON.stringify({ error: message, denied: message.startsWith('Permission denied') })
    }
  }

  /**
   * Calls an MCP tool through the permission gate. Denied or failed calls come
   * back as a clear error result, so the agent can tell the model what happened.
   */
  async callMcpTool(input: McpCallToolRequest, signal: AbortSignal): Promise<McpToolCallResult> {
    let argumentsText: string
    try {
      argumentsText = JSON.stringify(input.arguments ?? {}).slice(0, 500)
    } catch {
      argumentsText = '[unreadable arguments]'
    }
    const detail = `${input.server}/${input.tool} with arguments ${argumentsText}`
    try {
      if (!this.options.mcpManager) {
        throw new Error('MCP tools are not available.')
      }
      await this.authorize('mcp-tool', detail, input.requestId, signal, {
        server: input.server,
        tool: input.tool,
        arguments: input.arguments
      })
      const content = await this.options.mcpManager.callTool(input.server, input.tool, input.arguments)
      return { ok: true, content, error: null, denied: false }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The MCP tool call failed.'
      return { ok: false, content: null, error: message, denied: message.startsWith('Permission denied') }
    }
  }

  private async runVerification(command: string, root: string): Promise<{ stdout: string; stderr: string }> {
    const isWindows = process.platform === 'win32'
    const shell = isWindows ? process.env.ComSpec || 'cmd.exe' : 'sh'
    const shellArgs = isWindows ? ['/d', '/s', '/c', command] : ['-c', command]
    const result = await runChildProcess(shell, shellArgs, { cwd: root }, AGENT_VERIFY_TIMEOUT_MS)
    if (result.timedOut) {
      throw new Error(`Verification timed out after ${AGENT_VERIFY_TIMEOUT_MS} ms.`)
    }
    if (result.error) {
      throw new Error(`Verification failed: ${result.error.message}`)
    }
    if (result.code !== 0) {
      throw new Error(`Verification failed: ${result.stderr.trim() || `exit code ${result.code}`}.`)
    }
    return { stdout: result.stdout, stderr: result.stderr }
  }

  hasUndo(): boolean {
    return this.lastBackup !== null
  }

  private async gatherContext(
    request: AgentRunRequest,
    signal: AbortSignal
  ): Promise<{ files: { path: string; content: string }[]; outline: string[] }> {
    const files = new Map<string, string>()
    let totalChars = 0

    // Project memory, rules, and approved specs are always part of the agent's context.
    for (const memoryPath of ['AGENTS.md', '.cometflow/memory.md']) {
      const normalized = memoryPath.replace(/\\/g, '/').trim()
      if (files.has(normalized) || files.size >= AGENT_MAX_CONTEXT_FILES) continue
      try {
        const opened = await this.options.projectFiles.readFile(normalized)
        let content = opened.content
        if (content.length > AGENT_MAX_FILE_CONTEXT_CHARS) {
          content = content.slice(0, AGENT_MAX_FILE_CONTEXT_CHARS)
        }
        if (totalChars + content.length <= AGENT_MAX_CONTEXT_CHARS) {
          files.set(normalized, content)
          totalChars += content.length
        }
      } catch {
        // Missing memory files are optional.
      }
    }

    // Saved specs live in docs/specs. Older releases used .cometflow/specs, so
    // read both folders, with the canonical docs/specs folder first, so an old
    // spec is never lost.
    try {
      const search = await this.options.projectFiles.searchFiles(false)
      const specFolders = ['docs/specs', '.cometflow/specs']
      const specPaths: string[] = []
      const seenSpecPaths = new Set<string>()
      for (const folder of specFolders) {
        const prefix = `${folder}/`
        for (const rawPath of search.files ?? []) {
          const normalized = rawPath.replace(/\\/g, '/')
          if (!normalized.startsWith(prefix) || !normalized.endsWith('.md')) continue
          if (seenSpecPaths.has(normalized)) continue
          seenSpecPaths.add(normalized)
          specPaths.push(normalized)
        }
      }
      for (const specPath of specPaths) {
        const normalized = specPath.replace(/\\/g, '/').trim()
        if (files.has(normalized) || files.size >= AGENT_MAX_CONTEXT_FILES) continue
        try {
          const opened = await this.options.projectFiles.readFile(normalized)
          let content = opened.content
          if (content.length > AGENT_MAX_FILE_CONTEXT_CHARS) content = content.slice(0, AGENT_MAX_FILE_CONTEXT_CHARS)
          if (totalChars + content.length <= AGENT_MAX_CONTEXT_CHARS) {
            files.set(normalized, content)
            totalChars += content.length
          }
        } catch {
          // Missing spec files are optional.
        }
      }
    } catch {
      // Spec listing is optional.
    }

    const tryAdd = async (relativePath: string): Promise<void> => {
      if (signal.aborted) throw new Error('Stopped.')
      const normalized = relativePath.replace(/\\/g, '/').trim()
      if (!normalized || isBlockedContextPath(normalized)) return
      if (files.has(normalized)) return
      if (files.size >= AGENT_MAX_CONTEXT_FILES) return

      // Explicit .env request is a hard stop.
      if (isEnvFilePath(normalized)) {
        throw new Error('The agent cannot include .env files. Remove them from the request and try again.')
      }

      let content: string
      try {
        const opened = await this.options.projectFiles.readFile(normalized)
        content = opened.content
      } catch {
        return
      }

      if (content.length > AGENT_MAX_FILE_CONTEXT_CHARS) {
        content = content.slice(0, AGENT_MAX_FILE_CONTEXT_CHARS)
      }
      if (totalChars + content.length > AGENT_MAX_CONTEXT_CHARS) {
        return
      }
      files.set(normalized, content)
      totalChars += content.length
    }

    // Open file first.
    if (request.openFilePath) {
      await tryAdd(request.openFilePath)
      const openContent = files.get(request.openFilePath.replace(/\\/g, '/').trim())
      if (openContent) {
        for (const specifier of extractImportSpecifiers(openContent)) {
          const resolved = resolveRelativeImport(request.openFilePath, specifier)
          if (!resolved) continue
          // Try the path as-is and with common extensions.
          const candidates = [resolved, `${resolved}.ts`, `${resolved}.tsx`, `${resolved}.js`, `${resolved}.jsx`, `${resolved}.json`, `${resolved}/index.ts`, `${resolved}/index.js`]
          for (const candidate of candidates) {
            await tryAdd(candidate)
          }
        }
      }
    }

    // Files named in the prompt.
    for (const named of extractNamedPaths(request.prompt)) {
      await tryAdd(named)
    }

    // Scope handling.
    if (request.scope === 'file') {
      if (request.scopePath) await tryAdd(request.scopePath)
    } else if (request.scope === 'folder' && request.scopePath) {
      await this.addFolderFiles(request.scopePath, tryAdd, signal)
    } else {
      // Project scope: add a small outline only.
    }

    // Env guard: if the user named an env file, stop.
    for (const named of extractNamedPaths(request.prompt)) {
      if (isEnvFilePath(named)) {
        throw new Error('The agent cannot include .env files. Remove them from the request and try again.')
      }
    }
    if (request.scopePath && isEnvFilePath(request.scopePath)) {
      throw new Error('The agent cannot include .env files. Remove them from the request and try again.')
    }
    if (request.openFilePath && isEnvFilePath(request.openFilePath)) {
      throw new Error('The agent cannot include .env files. Remove them from the request and try again.')
    }

    // Project outline.
    let outline: string[]
    try {
      const result = await this.options.projectFiles.searchFiles(false)
      outline = result.files.filter((path) => !isBlockedContextPath(path)).slice(0, 120)
    } catch {
      outline = []
    }

    // For folder scope, also include outline of that folder.
    if (request.scope === 'folder' && request.scopePath) {
      outline = outline.filter((path) => path === request.scopePath || path.startsWith(`${request.scopePath}/`))
    }
    if (request.scope === 'file' && request.openFilePath) {
      outline = [request.openFilePath]
    }

    return { files: [...files.entries()].map(([path, content]) => ({ path, content })), outline }
  }

  private async addFolderFiles(folder: string, tryAdd: (path: string) => Promise<void>, signal: AbortSignal): Promise<void> {
    const normalizedFolder = folder.replace(/\\/g, '/').trim()
    let entries: { name: string; kind: 'file' | 'directory' }[]
    try {
      entries = await this.options.projectFiles.list(normalizedFolder, false)
    } catch {
      return
    }
    for (const entry of entries) {
      if (signal.aborted) throw new Error('Stopped.')
      const child = normalizedFolder === '' ? entry.name : `${normalizedFolder}/${entry.name}`
      if (entry.kind === 'directory') {
        if (isIgnoredFolderName(entry.name)) continue
        await this.addFolderFiles(child, tryAdd, signal)
      } else {
        await tryAdd(child)
      }
    }
  }

  private backupPath(id: string): string {
    return join(this.options.backupDir, `agent-backup-${id}.json`)
  }

  private async persistBackup(manifest: AgentBackupManifest): Promise<void> {
    try {
      await mkdir(this.options.backupDir, { recursive: true })
      await writeFile(this.backupPath(manifest.id), JSON.stringify(manifest), 'utf8')
      // Keep a pointer to the latest backup.
      await writeFile(join(this.options.backupDir, 'agent-last-backup.json'), JSON.stringify({ id: manifest.id }), 'utf8')
    } catch {
      // Backup persistence is best effort; in-memory undo still works.
    }
  }
}

export type { AgentPlan, AgentOperation, AgentFileDiff, AgentScope, AgentEvent }