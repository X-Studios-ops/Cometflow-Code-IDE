import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import {
  DEFAULT_MCP_TIMEOUT_MS,
  MCP_CONFIG_PATH,
  parseMcpConfig,
  type McpServerConfig,
  type McpServerStatus,
  type McpToolInfo
} from '@shared/mcp'

const PROTOCOL_VERSION = '2024-11-05'
const CLIENT_INFO = { name: 'Cometflow IDE', version: '2.4.0' }

interface JsonRpcResponse {
  jsonrpc?: unknown
  id?: unknown
  result?: unknown
  error?: { code?: unknown; message?: unknown }
}

interface PendingRequest {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
  method: string
}

export interface McpClientOptions {
  cwd?: string
  timeoutMs?: number
  env?: NodeJS.ProcessEnv
}

export interface McpClient {
  readonly name: string
  readonly transport: McpServerConfig['transport']
  connect(signal?: AbortSignal): Promise<McpToolInfo[]>
  listTools(signal?: AbortSignal): Promise<McpToolInfo[]>
  callTool(name: string, args: unknown, signal?: AbortSignal): Promise<unknown>
  status(): McpServerStatus
  close(): void
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseTools(result: unknown): McpToolInfo[] {
  if (!isRecord(result) || !Array.isArray(result.tools)) return []
  const tools: McpToolInfo[] = []
  for (const raw of result.tools) {
    if (!isRecord(raw) || typeof raw.name !== 'string' || raw.name.length === 0) continue
    tools.push({
      name: raw.name,
      description: typeof raw.description === 'string' ? raw.description : '',
      inputSchema: raw.inputSchema ?? null
    })
  }
  return tools
}

function rpcErrorText(error: unknown): string {
  if (!isRecord(error)) return 'unknown error'
  const code = typeof error.code === 'number' ? error.code : 'unknown'
  const message = typeof error.message === 'string' ? error.message : 'unknown error'
  return `MCP error ${code}: ${message}`
}

function abortError(signal?: AbortSignal): Error | null {
  return signal?.aborted ? new Error('The MCP request was stopped.') : null
}

class BaseMcpClient {
  protected tools: McpToolInfo[] = []
  protected state: McpServerStatus['state'] = 'connecting'
  protected lastError: string | null = null
  protected nextId = 1
  protected readonly timeoutMs: number
  protected readonly pending = new Map<number, PendingRequest>()

  constructor(
    protected readonly config: McpServerConfig,
    timeoutMs: number
  ) {
    this.timeoutMs = timeoutMs
  }

  get name(): string {
    return this.config.name
  }

  get transport(): McpServerConfig['transport'] {
    return this.config.transport
  }

  status(): McpServerStatus {
    return {
      name: this.config.name,
      transport: this.config.transport,
      state: this.state,
      error: this.lastError,
      tools: this.tools.map((tool) => ({ ...tool }))
    }
  }

  protected nextRequestId(): number {
    const id = this.nextId
    this.nextId += 1
    return id
  }

  protected track(id: number, method: string, signal?: AbortSignal): Promise<unknown> {
    const aborted = abortError(signal)
    if (aborted) return Promise.reject(aborted)
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!this.pending.has(id)) return
        this.pending.delete(id)
        reject(new Error(`MCP request "${method}" to "${this.config.name}" timed out after ${this.timeoutMs} ms.`))
      }, this.timeoutMs)
      timer.unref?.()
      const onAbort = (): void => {
        const pending = this.pending.get(id)
        if (!pending) return
        clearTimeout(pending.timer)
        this.pending.delete(id)
        reject(new Error('The MCP request was stopped.'))
      }
      if (signal) signal.addEventListener('abort', onAbort, { once: true })
      const settle = (fn: () => void): void => {
        if (signal) signal.removeEventListener('abort', onAbort)
        fn()
      }
      this.pending.set(id, {
        method,
        timer,
        resolve: (value) => settle(() => resolve(value)),
        reject: (error) => settle(() => reject(error))
      })
    })
  }

  protected handleMessage(raw: string): void {
    const text = raw.trim()
    if (text.length === 0) return
    let message: unknown
    try {
      message = JSON.parse(text)
    } catch {
      this.failAll(`The MCP server "${this.config.name}" sent invalid JSON.`)
      return
    }
    if (!isRecord(message)) {
      this.failAll(`The MCP server "${this.config.name}" sent an invalid message.`)
      return
    }
    const reply = message as JsonRpcResponse
    const id = typeof reply.id === 'number' ? reply.id : null
    if (id === null) return
    const pending = this.pending.get(id)
    if (!pending) return
    clearTimeout(pending.timer)
    this.pending.delete(id)
    if (reply.error !== undefined) {
      pending.reject(new Error(rpcErrorText(reply.error)))
    } else {
      pending.resolve(reply.result ?? null)
    }
  }

  protected failAll(message: string): void {
    this.lastError = message
    this.state = 'error'
    for (const [id, pending] of this.pending.entries()) {
      this.pending.delete(id)
      clearTimeout(pending.timer)
      pending.reject(new Error(message))
    }
  }
}

/** MCP client over stdio: newline-delimited JSON-RPC on the child's stdin and stdout. */
export class StdioMcpClient extends BaseMcpClient implements McpClient {
  private child: ChildProcessWithoutNullStreams | null = null
  private closed = false
  private buffer = ''
  private readonly cwd: string | undefined
  private readonly env: NodeJS.ProcessEnv | undefined
  private readonly spawnImpl: typeof spawn

  constructor(config: McpServerConfig, options: McpClientOptions & { spawnImpl?: typeof spawn } = {}) {
    super(config, options.timeoutMs ?? DEFAULT_MCP_TIMEOUT_MS)
    this.cwd = options.cwd
    this.env = options.env
    this.spawnImpl = options.spawnImpl ?? spawn
  }

  private start(): void {
    if (this.child || this.closed) return
    const command = this.config.command
    if (!command) {
      this.failAll(`MCP server "${this.config.name}" has no command.`)
      return
    }
    let child: ChildProcessWithoutNullStreams
    try {
      child = this.spawnImpl(command, this.config.args ?? [], {
        cwd: this.cwd,
        env: this.env ?? process.env,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
        shell: false
      }) as ChildProcessWithoutNullStreams
    } catch (error) {
      this.failAll(`Could not start MCP server "${this.config.name}": ${error instanceof Error ? error.message : String(error)}`)
      return
    }
    this.child = child
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      this.buffer += chunk
      let newline = this.buffer.indexOf('\n')
      while (newline !== -1) {
        const line = this.buffer.slice(0, newline)
        this.buffer = this.buffer.slice(newline + 1)
        this.handleMessage(line)
        newline = this.buffer.indexOf('\n')
      }
    })
    child.stderr.on('data', () => undefined)
    child.stdin.on('error', () => undefined)
    child.on('error', (error) => {
      if (this.closed) return
      this.failAll(`Could not start MCP server "${this.config.name}": ${error.message}`)
    })
    child.on('exit', (code, signal) => {
      if (this.closed) return
      const reason = signal ? `signal ${signal}` : `exit code ${code ?? 'unknown'}`
      this.failAll(`The MCP server "${this.config.name}" stopped unexpectedly (${reason}).`)
    })
  }

  private send(payload: unknown): void {
    const child = this.child
    if (!child || child.killed || child.stdin.destroyed) {
      throw new Error(`The MCP server "${this.config.name}" is not running.`)
    }
    child.stdin.write(`${JSON.stringify(payload)}\n`)
  }

  private request(method: string, params: unknown, signal?: AbortSignal): Promise<unknown> {
    const aborted = abortError(signal)
    if (aborted) return Promise.reject(aborted)
    if (this.state === 'error' && this.lastError) return Promise.reject(new Error(this.lastError))
    this.start()
    if (this.state === 'error' && this.lastError) return Promise.reject(new Error(this.lastError))
    const id = this.nextRequestId()
    const promise = this.track(id, method, signal)
    try {
      this.send({ jsonrpc: '2.0', id, method, params })
    } catch (error) {
      // Fail the tracked request right away; failAll clears it from the pending list.
      const pending = this.pending.get(id)
      if (pending) {
        clearTimeout(pending.timer)
        this.pending.delete(id)
      }
      return Promise.reject(error instanceof Error ? error : new Error(String(error)))
    }
    return promise
  }

  private notify(method: string, params: unknown): void {
    try {
      this.send({ jsonrpc: '2.0', method, params })
    } catch {
      // A notification to a stopped server has no reply to wait for.
    }
  }

  async connect(signal?: AbortSignal): Promise<McpToolInfo[]> {
    this.state = 'connecting'
    this.lastError = null
    try {
      await this.request(
        'initialize',
        { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO },
        signal
      )
      this.notify('notifications/initialized', {})
      const tools = await this.listTools(signal)
      this.state = 'ready'
      return tools
    } catch (error) {
      this.failAll(error instanceof Error ? error.message : 'The MCP server could not connect.')
      throw error
    }
  }

  async listTools(signal?: AbortSignal): Promise<McpToolInfo[]> {
    const result = await this.request('tools/list', {}, signal)
    this.tools = parseTools(result)
    return this.tools
  }

  async callTool(name: string, args: unknown, signal?: AbortSignal): Promise<unknown> {
    return this.request('tools/call', { name, arguments: args ?? {} }, signal)
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    for (const [id, pending] of this.pending.entries()) {
      this.pending.delete(id)
      clearTimeout(pending.timer)
      pending.reject(new Error('The MCP server was closed.'))
    }
    const child = this.child
    this.child = null
    if (!child) return
    try {
      child.stdin.end()
      child.kill('SIGTERM')
    } catch {
      // The process may already be gone.
    }
    const force = setTimeout(() => {
      try {
        child.kill('SIGKILL')
      } catch {
        // The process may already be gone.
      }
    }, 1_000)
    force.unref?.()
  }
}

function parseSsePayload(text: string): unknown[] {
  const messages: unknown[] = []
  const events = text.split(/\r?\n\r?\n/)
  for (const event of events) {
    const dataLines = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).replace(/^ /, ''))
    if (dataLines.length === 0) continue
    try {
      messages.push(JSON.parse(dataLines.join('\n')))
    } catch {
      throw new Error('The MCP server sent invalid JSON in an SSE event.')
    }
  }
  return messages
}

/** MCP client over streamable HTTP. Handles JSON responses and SSE event-stream responses. */
export class HttpMcpClient extends BaseMcpClient implements McpClient {
  private readonly url: string
  private readonly fetchImpl: typeof fetch
  private sessionId: string | null = null
  private closed = false

  constructor(config: McpServerConfig, options: McpClientOptions & { fetchImpl?: typeof fetch } = {}) {
    super(config, options.timeoutMs ?? DEFAULT_MCP_TIMEOUT_MS)
    this.url = config.url ?? ''
    this.fetchImpl = options.fetchImpl ?? fetch
  }

  private headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': PROTOCOL_VERSION,
      ...(this.sessionId ? { 'mcp-session-id': this.sessionId } : {})
    }
  }

  private async post(payload: unknown, signal?: AbortSignal): Promise<Response> {
    const aborted = abortError(signal)
    if (aborted) throw aborted
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeoutMs)
    timer.unref?.()
    const onAbort = (): void => controller.abort()
    if (signal) signal.addEventListener('abort', onAbort, { once: true })
    try {
      let response: Response
      try {
        response = await this.fetchImpl(this.url, {
          method: 'POST',
          headers: this.headers(),
          body: JSON.stringify(payload),
          signal: controller.signal
        })
      } catch (error) {
        if (signal?.aborted) throw new Error('The MCP request was stopped.', { cause: error })
        if (controller.signal.aborted) {
          throw new Error(`MCP request to "${this.config.name}" timed out after ${this.timeoutMs} ms.`, { cause: error })
        }
        throw new Error(`Could not reach MCP server "${this.config.name}": ${error instanceof Error ? error.message : String(error)}`, { cause: error })
      }
      const session = response.headers?.get?.('mcp-session-id')
      if (session) this.sessionId = session
      if (!response.ok) {
        const body = await response.text().catch(() => '')
        const snippet = body.trim().slice(0, 200)
        throw new Error(`MCP server "${this.config.name}" returned HTTP ${response.status}${snippet ? `: ${snippet}` : '.'}`)
      }
      return response
    } finally {
      clearTimeout(timer)
      if (signal) signal.removeEventListener('abort', onAbort)
    }
  }

  private async request(method: string, params: unknown, signal?: AbortSignal): Promise<unknown> {
    if (this.closed) throw new Error(`The MCP server "${this.config.name}" was closed.`)
    if (!this.url) throw new Error(`MCP server "${this.config.name}" has no URL.`)
    const id = this.nextRequestId()
    const response = await this.post({ jsonrpc: '2.0', id, method, params }, signal)
    const contentType = response.headers?.get?.('content-type') ?? ''
    let bodyText: string
    try {
      bodyText = await response.text()
    } catch (error) {
      throw new Error(`Could not read the MCP reply from "${this.config.name}": ${error instanceof Error ? error.message : String(error)}`, { cause: error })
    }
    let messages: unknown[]
    if (contentType.includes('text/event-stream')) {
      messages = parseSsePayload(bodyText)
    } else {
      if (bodyText.trim().length === 0) {
        throw new Error(`The MCP server "${this.config.name}" sent an empty response to "${method}".`)
      }
      try {
        messages = [JSON.parse(bodyText)]
      } catch {
        throw new Error(`The MCP server "${this.config.name}" sent invalid JSON.`)
      }
    }
    for (const message of messages) {
      if (!isRecord(message)) continue
      const reply = message as JsonRpcResponse
      if (reply.id !== id) continue
      if (reply.error !== undefined) throw new Error(rpcErrorText(reply.error))
      return reply.result ?? null
    }
    throw new Error(`The MCP server "${this.config.name}" did not return a response for "${method}".`)
  }

  private async notify(method: string, params: unknown): Promise<void> {
    try {
      await this.post({ jsonrpc: '2.0', method, params })
    } catch {
      // Notifications do not need a reply; a failure here is not fatal for the call.
    }
  }

  async connect(signal?: AbortSignal): Promise<McpToolInfo[]> {
    this.state = 'connecting'
    this.lastError = null
    try {
      await this.request(
        'initialize',
        { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO },
        signal
      )
      await this.notify('notifications/initialized', {})
      const tools = await this.listTools(signal)
      this.state = 'ready'
      return tools
    } catch (error) {
      this.failAll(error instanceof Error ? error.message : 'The MCP server could not connect.')
      throw error
    }
  }

  async listTools(signal?: AbortSignal): Promise<McpToolInfo[]> {
    const result = await this.request('tools/list', {}, signal)
    this.tools = parseTools(result)
    return this.tools
  }

  async callTool(name: string, args: unknown, signal?: AbortSignal): Promise<unknown> {
    return this.request('tools/call', { name, arguments: args ?? {} }, signal)
  }

  close(): void {
    this.closed = true
  }
}

export interface McpConfigSource {
  readFile: (path: string) => Promise<{ content: string }>
}

export interface McpManagerOptions {
  getRoot: () => string | null
  projectFiles: McpConfigSource
  timeoutMs?: number
  fetchImpl?: typeof fetch
  createStdioClient?: (config: McpServerConfig, options: McpClientOptions) => McpClient
  createHttpClient?: (config: McpServerConfig, options: McpClientOptions & { fetchImpl?: typeof fetch }) => McpClient
}

/** Owns the MCP clients for the open folder: loads config, connects, routes calls, and cleans up. */
export class McpManager {
  private readonly clients = new Map<string, McpClient>()
  private readonly timeoutMs: number

  constructor(private readonly options: McpManagerOptions) {
    this.timeoutMs = options.timeoutMs ?? DEFAULT_MCP_TIMEOUT_MS
  }

  private createClient(config: McpServerConfig): McpClient {
    if (config.transport === 'http') {
      if (this.options.createHttpClient) return this.options.createHttpClient(config, { timeoutMs: this.timeoutMs, fetchImpl: this.options.fetchImpl })
      return new HttpMcpClient(config, { timeoutMs: this.timeoutMs, fetchImpl: this.options.fetchImpl })
    }
    if (this.options.createStdioClient) return this.options.createStdioClient(config, { cwd: this.options.getRoot() ?? undefined, timeoutMs: this.timeoutMs })
    return new StdioMcpClient(config, { cwd: this.options.getRoot() ?? undefined, timeoutMs: this.timeoutMs })
  }

  private async loadConfigs(): Promise<McpServerConfig[]> {
    const root = this.options.getRoot()
    if (!root) return []
    let text: string
    try {
      const opened = await this.options.projectFiles.readFile(MCP_CONFIG_PATH)
      text = opened.content
    } catch {
      return []
    }
    return parseMcpConfig(text)
  }

  /** Connects any server from the config that is not connected yet and returns every server state. */
  async list(): Promise<McpServerStatus[]> {
    const root = this.options.getRoot()
    if (!root) {
      return []
    }
    const configs = await this.loadConfigs()
    const names = new Set(configs.map((config) => config.name))
    for (const [name, client] of this.clients.entries()) {
      if (!names.has(name)) {
        client.close()
        this.clients.delete(name)
      }
    }
    const configsToConnect = configs.filter((config) => !this.clients.has(config.name))
    const statuses = await Promise.all(
      configs.map(async (config) => {
        let client = this.clients.get(config.name)
        if (!client) {
          client = this.createClient(config)
          this.clients.set(config.name, client)
        }
        return client
      })
    )
    if (configsToConnect.length > 0) {
      await Promise.all(
        configsToConnect.map(async (config) => {
          const client = this.clients.get(config.name)
          if (!client) return
          try {
            await client.connect()
          } catch {
            // The client stores the clean error message in its status.
          }
        })
      )
    }
    return statuses.map((client) => client.status())
  }

  /** Closes every client, reloads the config file, and connects again. */
  async refresh(): Promise<McpServerStatus[]> {
    this.closeAll()
    return this.list()
  }

  async callTool(server: string, tool: string, args: unknown): Promise<unknown> {
    const root = this.options.getRoot()
    if (!root) throw new Error('Open a folder first.')
    if (!this.clients.has(server)) {
      const statuses = await this.list()
      if (!statuses.some((item) => item.name === server)) {
        throw new Error(`MCP server "${server}" is not configured.`)
      }
    }
    const client = this.clients.get(server)
    if (!client) throw new Error(`MCP server "${server}" is not connected.`)
    const status = client.status()
    if (status.state === 'error') {
      throw new Error(status.error ?? `MCP server "${server}" is not available.`)
    }
    if (status.state === 'connecting') {
      try {
        await client.connect()
      } catch (error) {
        throw new Error(client.status().error ?? `MCP server "${server}" is not available.`, { cause: error })
      }
    }
    try {
      return await client.callTool(tool, args)
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : `The MCP tool "${tool}" failed.`, { cause: error })
    }
  }

  private closeAll(): void {
    for (const client of this.clients.values()) {
      try {
        client.close()
      } catch {
        // Keep closing the other clients.
      }
    }
    this.clients.clear()
  }

  dispose(): void {
    this.closeAll()
  }
}
