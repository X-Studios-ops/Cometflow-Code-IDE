import { spawn, type ChildProcess } from 'node:child_process'
import { parseLspFrame } from '@shared/lsp'
import { filesystemPathToUri } from './file-uri'
import { resolveLanguageServerLaunch, type LanguageServerLaunch, type LspLanguage } from './resolve-server'
export type { LspLanguage }
export type LspStatus = 'starting' | 'ready' | 'missing' | 'crashed' | 'degraded' | 'timed-out'

export interface LspDiagnosticEvent {
  uri: string
  diagnostics: unknown[]
}

export interface LspStatusEvent {
  language: LspLanguage
  status: LspStatus
  message?: string
}

/**
 * All LSP time limits in one place. Tests override these with small values.
 * - requestMs: normal requests (hover, completion, definition, ...). 10 s is
 *   generous for a busy server, but keeps a wedged server from blocking the UI.
 * - initializeMs: the handshake, because a server may index the project first.
 * - healthCheckMs: how long a timed-out server gets to answer shutdown.
 * - shutdownGraceMs: how long a killed server gets before SIGKILL.
 * - restartDelayMs: pause before a fresh server is spawned.
 */
export interface LspTimeouts {
  requestMs: number
  initializeMs: number
  healthCheckMs: number
  shutdownGraceMs: number
  restartDelayMs: number
}

export const DEFAULT_LSP_TIMEOUTS: LspTimeouts = {
  requestMs: 10_000,
  initializeMs: 30_000,
  healthCheckMs: 2_000,
  shutdownGraceMs: 1_000,
  restartDelayMs: 250
}

export class LspTimeoutError extends Error {
  readonly code = 'LSP_TIMEOUT'
  readonly method: string
  readonly timeoutMs: number

  constructor(method: string, timeoutMs: number) {
    super(`Language server request "${method}" timed out after ${timeoutMs} ms.`)
    this.name = 'LspTimeoutError'
    this.method = method
    this.timeoutMs = timeoutMs
  }
}

interface PendingRequest {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
  method: string
}

interface ServerState {
  language: LspLanguage
  process: ChildProcess | null
  status: LspStatus
  rootUri: string
  buffer: string
  nextId: number
  pending: Map<number, PendingRequest>
  restarts: number
  disposed: boolean
  restartTimer: ReturnType<typeof setTimeout> | null
  shutdownTimer: ReturnType<typeof setTimeout> | null
  killTimers: Set<ReturnType<typeof setTimeout>>
  healthCheckId: number | null
  healthCheckReply: (() => void) | null
  healthCheckTimer: ReturnType<typeof setTimeout> | null
  recovering: boolean
}

export class LspManager {
  private servers = new Map<LspLanguage, ServerState>()
  private onStatus: (event: LspStatusEvent) => void
  private onDiagnostics: (event: LspDiagnosticEvent) => void

  constructor(options: {
    onStatus: (event: LspStatusEvent) => void
    onDiagnostics: (event: LspDiagnosticEvent) => void
    spawn?: typeof spawn
    resolveServer?: (language: LspLanguage) => LanguageServerLaunch | null
    timeouts?: Partial<LspTimeouts>
  }) {
    this.onStatus = options.onStatus
    this.onDiagnostics = options.onDiagnostics
    this.spawnFn = options.spawn ?? spawn
    this.resolveServer = options.resolveServer ?? ((language) => resolveLanguageServerLaunch(language))
    this.timeouts = { ...DEFAULT_LSP_TIMEOUTS, ...(options.timeouts ?? {}) }
  }

  private spawnFn: typeof spawn
  private resolveServer: (language: LspLanguage) => LanguageServerLaunch | null
  private timeouts: LspTimeouts

  start(language: LspLanguage, rootPath: string): void {
    if (this.servers.has(language)) return
    const rootUri = filesystemPathToUri(rootPath)
    const state: ServerState = {
      language,
      process: null,
      status: 'starting',
      rootUri,
      buffer: '',
      nextId: 1,
      pending: new Map(),
      restarts: 0,
      disposed: false,
      restartTimer: null,
      shutdownTimer: null,
      killTimers: new Set(),
      healthCheckId: null,
      healthCheckReply: null,
      healthCheckTimer: null,
      recovering: false
    }
    this.servers.set(language, state)
    this.emitStatus(state, 'starting')
    this.launch(state)
  }

  stop(language: LspLanguage): void {
    const state = this.servers.get(language)
    if (!state) return
    state.disposed = true
    this.clearStateTimers(state)
    this.rejectAllPending(state, new Error('Language server stopped.'))
    this.shutdown(state)
    this.servers.delete(language)
  }

  stopAll(): void {
    for (const language of Array.from(this.servers.keys())) {
      this.stop(language)
    }
  }

  /** Stops every server and rejects every pending request. */
  dispose(): void {
    this.stopAll()
  }

  getStatus(language: LspLanguage): LspStatus | null {
    return this.servers.get(language)?.status ?? null
  }

  getPendingCount(language: LspLanguage): number {
    return this.servers.get(language)?.pending.size ?? 0
  }

  async request(language: LspLanguage, method: string, params: unknown): Promise<unknown> {
    const state = this.servers.get(language)
    if (!state || state.status !== 'ready' || !state.process) {
      throw new Error(`Language server for ${language} is not ready.`)
    }
    const id = state.nextId++
    const timeoutMs = this.timeouts.requestMs
    const payload = { jsonrpc: '2.0', id, method, params }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.handleTimeout(state, id, method, timeoutMs)
      }, timeoutMs)
      state.pending.set(id, { resolve, reject, timer, method })
      if (!this.write(state, payload)) {
        state.pending.delete(id)
        clearTimeout(timer)
        const error = new Error('Could not send the request to the language server.')
        reject(error)
        this.handleConnectionFailure(state, state.process, error)
      }
    })
  }

  notify(language: LspLanguage, method: string, params: unknown): void {
    const state = this.servers.get(language)
    if (!state || !state.process) return
    this.write(state, { jsonrpc: '2.0', method, params })
  }

  private launch(state: ServerState): void {
    if (state.disposed) return
    const launch = this.resolveServer(state.language)
    if (!launch) {
      state.status = 'missing'
      this.emitStatus(state, 'missing', 'Language server binary not found.')
      return
    }

    const child = this.spawnFn(launch.command, launch.args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: launch.env ? { ...process.env, ...launch.env } : undefined,
      shell: false,
      windowsHide: true,
      windowsVerbatimArguments: launch.windowsVerbatimArguments
    })
    state.process = child
    state.buffer = ''
    state.recovering = false

    child.stdout?.on('data', (chunk: Buffer) => {
      if (state.process !== child) return
      state.buffer += chunk.toString('utf8')
      const parsed = parseLspFrame(state.buffer)
      state.buffer = parsed.remainder
      for (const message of parsed.messages) {
        this.handleMessage(state, message)
      }
    })

    child.stdin?.on('error', (error: Error) => {
      this.handleConnectionFailure(state, child, new Error(`Language server connection failed: ${error.message}`))
    })

    child.on('exit', (code) => {
      if (state.process !== child) return
      state.process = null
      this.clearStateTimers(state)
      this.rejectAllPending(state, new Error(`Language server exited (code ${code ?? 'unknown'}).`))
      if (state.disposed) return
      this.scheduleRestart(state, 'crashed', `Language server exited with code ${code}.`)
    })

    child.on('error', (error) => {
      this.handleConnectionFailure(state, child, new Error(`Language server failed: ${error.message}`))
    })

    // Initialize handshake with its own bounded timeout.
    const id = state.nextId++
    const initParams = {
      processId: process.pid,
      rootUri: state.rootUri,
      capabilities: {}
    }
    const initializeMs = this.timeouts.initializeMs
    const timer = setTimeout(() => {
      this.handleTimeout(state, id, 'initialize', initializeMs)
    }, initializeMs)
    state.pending.set(id, {
      resolve: () => {
        clearTimeout(timer)
        this.write(state, { jsonrpc: '2.0', method: 'initialized', params: {} })
        this.emitStatus(state, 'ready')
      },
      reject: (error) => {
        clearTimeout(timer)
        // A timeout is handled by handleTimeout(); connection failures by
        // handleConnectionFailure(). Neither needs this second cleanup pass.
        if (state.disposed || error instanceof LspTimeoutError) return
        if (state.process !== child) return
        this.rejectAllPending(state, new Error('Language server initialize failed.'))
        this.emitStatus(state, 'crashed', error.message)
        this.terminateChild(state, child)
        this.scheduleRestart(state, 'crashed', error.message)
      },
      timer,
      method: 'initialize'
    })
    if (!this.write(state, { jsonrpc: '2.0', id, method: 'initialize', params: initParams })) {
      clearTimeout(timer)
      state.pending.delete(id)
      this.handleConnectionFailure(state, child, new Error('Could not send initialize to the language server.'))
    }
  }

  private handleTimeout(state: ServerState, id: number, method: string, timeoutMs: number): void {
    const entry = state.pending.get(id)
    if (!entry) return
    state.pending.delete(id)
    clearTimeout(entry.timer)
    const error = new LspTimeoutError(method, timeoutMs)
    entry.reject(error)
    if (state.disposed) return

    if (method === 'initialize') {
      this.rejectAllPending(state, new Error('Language server initialize timed out.'))
      this.emitStatus(state, 'timed-out', error.message)
      this.terminateChild(state, state.process)
      this.scheduleRestart(state, 'timed-out', `Language server initialize timed out after ${timeoutMs} ms.`)
      return
    }

    this.emitStatus(state, 'degraded', error.message)
    this.rejectAllPending(state, new Error('Language server stopped responding and is restarting.'))
    this.recoverFromTimeout(state)
  }

  /**
   * Sends a bounded shutdown health check to a timed-out server. If the server
   * answers we still replace it, because the stuck request may hold state.
   */
  private recoverFromTimeout(state: ServerState): void {
    if (state.disposed || state.recovering) return
    state.recovering = true
    const child = state.process
    if (!child) {
      state.recovering = false
      this.scheduleRestart(state, 'timed-out', 'Language server did not recover after a timeout.')
      return
    }

    const id = state.nextId++
    let finished = false
    const finish = (answered: boolean): void => {
      if (finished) return
      finished = true
      if (state.healthCheckTimer) {
        clearTimeout(state.healthCheckTimer)
        state.healthCheckTimer = null
      }
      if (state.healthCheckId === id) {
        state.healthCheckId = null
        state.healthCheckReply = null
      }
      state.recovering = false
      if (state.disposed) return
      this.rejectAllPending(state, new Error('Language server restarted after a timeout.'))
      if (answered) {
        this.write(state, { jsonrpc: '2.0', method: 'exit', params: null })
      }
      this.terminateChild(state, child)
      this.scheduleRestart(state, 'timed-out', 'Language server did not recover after a timeout.')
    }

    state.healthCheckId = id
    state.healthCheckReply = () => finish(true)
    state.healthCheckTimer = setTimeout(() => finish(false), this.timeouts.healthCheckMs)
    state.healthCheckTimer.unref?.()
    if (!this.write(state, { jsonrpc: '2.0', id, method: 'shutdown', params: null })) {
      finish(false)
    }
  }

  private handleConnectionFailure(state: ServerState, child: ChildProcess | null, error: Error): void {
    if (state.disposed) return
    if (child && state.process !== child) return
    if (state.process) state.process = null
    this.clearStateTimers(state)
    this.rejectAllPending(state, error)
    if (child) this.terminateChild(state, child)
    this.scheduleRestart(state, 'crashed', error.message)
  }

  private scheduleRestart(state: ServerState, failureStatus: 'crashed' | 'timed-out', failureMessage: string): void {
    if (state.disposed || state.restartTimer) return
    if (state.restarts >= 1) {
      this.emitStatus(state, failureStatus, failureMessage)
      return
    }
    state.restarts += 1
    state.restartTimer = setTimeout(() => {
      state.restartTimer = null
      if (state.disposed) return
      this.emitStatus(state, 'starting')
      this.launch(state)
    }, this.timeouts.restartDelayMs)
    state.restartTimer.unref?.()
  }

  private terminateChild(state: ServerState, child: ChildProcess | null): void {
    if (!child) return
    if (state.process === child) state.process = null
    try {
      child.kill()
    } catch {
      // The process may already be gone.
    }
    const timer = setTimeout(() => {
      state.killTimers.delete(timer)
      if (child.exitCode === null) {
        try {
          child.kill('SIGKILL')
        } catch {
          // The process may already be gone.
        }
      }
    }, this.timeouts.shutdownGraceMs)
    timer.unref?.()
    state.killTimers.add(timer)
    child.once('exit', () => {
      clearTimeout(timer)
      state.killTimers.delete(timer)
    })
  }

  private shutdown(state: ServerState): void {
    if (state.shutdownTimer) {
      clearTimeout(state.shutdownTimer)
      state.shutdownTimer = null
    }
    const child = state.process
    if (!child) return
    try {
      const id = state.nextId++
      this.write(state, { jsonrpc: '2.0', id, method: 'shutdown', params: null })
      this.write(state, { jsonrpc: '2.0', method: 'exit', params: null })
    } catch {
      // Ignore shutdown errors.
    }
    state.shutdownTimer = setTimeout(() => {
      state.shutdownTimer = null
      this.terminateChild(state, child)
    }, this.timeouts.shutdownGraceMs)
    state.shutdownTimer.unref?.()
  }

  private clearStateTimers(state: ServerState): void {
    if (state.restartTimer) {
      clearTimeout(state.restartTimer)
      state.restartTimer = null
    }
    if (state.shutdownTimer) {
      clearTimeout(state.shutdownTimer)
      state.shutdownTimer = null
    }
    for (const timer of state.killTimers) clearTimeout(timer)
    state.killTimers.clear()
    if (state.healthCheckTimer) {
      clearTimeout(state.healthCheckTimer)
      state.healthCheckTimer = null
    }
    state.healthCheckId = null
    state.healthCheckReply = null
  }

  private rejectAllPending(state: ServerState, error: Error): void {
    for (const pending of state.pending.values()) {
      clearTimeout(pending.timer)
      pending.reject(error)
    }
    state.pending.clear()
  }

  private handleMessage(state: ServerState, message: unknown): void {
    if (!isRecord(message)) return
    const record = message as Record<string, unknown>

    if (typeof record.id === 'number' && state.healthCheckId !== null && record.id === state.healthCheckId) {
      const reply = state.healthCheckReply
      state.healthCheckId = null
      state.healthCheckReply = null
      reply?.()
    } else if (typeof record.id === 'number') {
      const pending = state.pending.get(record.id)
      if (pending) {
        state.pending.delete(record.id)
        clearTimeout(pending.timer)
        if (record.error) {
          pending.reject(new Error(String((record.error as Record<string, unknown>).message ?? 'LSP error')))
        } else {
          pending.resolve(record.result)
        }
      }
    }

    if (record.method === 'textDocument/publishDiagnostics') {
      const params = record.params as { uri?: string; diagnostics?: unknown[] } | undefined
      if (params?.uri) {
        this.onDiagnostics({ uri: params.uri, diagnostics: params.diagnostics ?? [] })
      }
    }
  }

  private write(state: ServerState, payload: unknown): boolean {
    const stdin = state.process?.stdin
    if (!stdin || stdin.destroyed || !stdin.writable) return false
    try {
      const body = JSON.stringify(payload)
      stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`)
      return true
    } catch {
      return false
    }
  }

  private emitStatus(state: ServerState, status: LspStatus, message?: string): void {
    state.status = status
    this.onStatus({ language: state.language, status, message })
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
