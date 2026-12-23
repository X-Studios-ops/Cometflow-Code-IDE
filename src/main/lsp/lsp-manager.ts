import { spawn, type ChildProcess } from 'node:child_process'
import { parseLspFrame } from '@shared/lsp'
import { filesystemPathToUri } from './file-uri'
import { resolveLanguageServerLaunch, type LanguageServerLaunch, type LspLanguage } from './resolve-server'
export type { LspLanguage }
export type LspStatus = 'starting' | 'ready' | 'missing' | 'crashed'

export interface LspDiagnosticEvent {
  uri: string
  diagnostics: unknown[]
}

export interface LspStatusEvent {
  language: LspLanguage
  status: LspStatus
  message?: string
}

interface PendingRequest {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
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
  }) {
    this.onStatus = options.onStatus
    this.onDiagnostics = options.onDiagnostics
    this.spawnFn = options.spawn ?? spawn
    this.resolveServer = options.resolveServer ?? ((language) => resolveLanguageServerLaunch(language))
  }

  private spawnFn: typeof spawn
  private resolveServer: (language: LspLanguage) => LanguageServerLaunch | null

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
      shutdownTimer: null
    }
    this.servers.set(language, state)
    this.emitStatus(state, 'starting')
    this.launch(state)
  }

  stop(language: LspLanguage): void {
    const state = this.servers.get(language)
    if (!state) return
    state.disposed = true
    if (state.restartTimer) {
      clearTimeout(state.restartTimer)
      state.restartTimer = null
    }
    for (const pending of state.pending.values()) {
      pending.reject(new Error('Language server stopped.'))
    }
    state.pending.clear()
    this.shutdown(state)
    this.servers.delete(language)
  }

  stopAll(): void {
    for (const language of Array.from(this.servers.keys())) {
      this.stop(language)
    }
  }

  async request(language: LspLanguage, method: string, params: unknown): Promise<unknown> {
    const state = this.servers.get(language)
    if (!state || state.status !== 'ready' || !state.process) {
      throw new Error(`Language server for ${language} is not ready.`)
    }
    const id = state.nextId++
    const payload = { jsonrpc: '2.0', id, method, params }
    return new Promise((resolve, reject) => {
      state.pending.set(id, { resolve, reject })
      this.write(state, payload)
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

    child.stdout.on('data', (chunk: Buffer) => {
      state.buffer += chunk.toString('utf8')
      const parsed = parseLspFrame(state.buffer)
      state.buffer = parsed.remainder
      for (const message of parsed.messages) {
        this.handleMessage(state, message)
      }
    })

    child.on('exit', (code) => {
      if (state.disposed) return
      for (const pending of state.pending.values()) {
        pending.reject(new Error('Language server exited.'))
      }
      state.pending.clear()
      state.process = null
      if (state.restarts < 1) {
        state.restarts += 1
        state.status = 'starting'
        this.emitStatus(state, 'starting')
        state.restartTimer = setTimeout(() => {
          state.restartTimer = null
          this.launch(state)
        }, 250)
      } else {
        state.status = 'crashed'
        this.emitStatus(state, 'crashed', `Language server exited with code ${code}.`)
      }
    })

    child.on('error', (error) => {
      if (state.disposed) return
      state.process = null
      if (state.restarts < 1) {
        state.restarts += 1
        state.status = 'starting'
        this.emitStatus(state, 'starting')
        state.restartTimer = setTimeout(() => {
          state.restartTimer = null
          this.launch(state)
        }, 250)
      } else {
        state.status = 'crashed'
        this.emitStatus(state, 'crashed', error.message)
      }
    })

    // Initialize handshake.
    const id = state.nextId++
    const initParams = {
      processId: process.pid,
      rootUri: state.rootUri,
      capabilities: {}
    }
    state.pending.set(id, {
      resolve: () => {
        this.write(state, { jsonrpc: '2.0', method: 'initialized', params: {} })
        state.status = 'ready'
        this.emitStatus(state, 'ready')
      },
      reject: (error) => {
        state.status = 'crashed'
        this.emitStatus(state, 'crashed', error.message)
      }
    })
    this.write(state, { jsonrpc: '2.0', id, method: 'initialize', params: initParams })
  }

  private shutdown(state: ServerState): void {
    if (state.shutdownTimer) {
      clearTimeout(state.shutdownTimer)
      state.shutdownTimer = null
    }
    if (!state.process) return
    try {
      const id = state.nextId++
      state.pending.set(id, { resolve: () => undefined, reject: () => undefined })
      this.write(state, { jsonrpc: '2.0', id, method: 'shutdown', params: null })
      this.write(state, { jsonrpc: '2.0', method: 'exit', params: null })
    } catch {
      // Ignore shutdown errors.
    }
    state.shutdownTimer = setTimeout(() => {
      state.shutdownTimer = null
      if (state.process) state.process.kill()
    }, 500)
  }

  private handleMessage(state: ServerState, message: unknown): void {
    if (!isRecord(message)) return
    const record = message as Record<string, unknown>

    if (typeof record.id === 'number') {
      const pending = state.pending.get(record.id)
      if (pending) {
        state.pending.delete(record.id)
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

  private write(state: ServerState, payload: unknown): void {
    if (!state.process?.stdin) return
    const body = JSON.stringify(payload)
    state.process.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`)
  }

  private emitStatus(state: ServerState, status: LspStatus, message?: string): void {
    state.status = status
    this.onStatus({ language: state.language, status, message })
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
