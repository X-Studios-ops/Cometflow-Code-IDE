import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { EventEmitter, PassThrough } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { parseLspFrame } from '@shared/lsp'
import { DEFAULT_LSP_TIMEOUTS, LspManager, LspTimeoutError, type LspStatusEvent } from './lsp-manager'

interface FakeServerOptions {
  initialize?: 'reply' | 'hang'
  replyToRequests?: boolean
  initializeDelayMs?: number
}

interface FakeProcess extends EventEmitter {
  stdout: PassThrough
  stdin: PassThrough
  stderr: PassThrough
  pid: number
  exitCode: number | null
  killed: boolean
  killSignals: (string | undefined)[]
  written: string[]
  kill: (signal?: string) => void
}

function createFakeServer(options: FakeServerOptions = {}): FakeProcess {
  const { initialize = 'reply', replyToRequests = true, initializeDelayMs = 10 } = options
  const stdout = new PassThrough()
  const stdin = new PassThrough()
  const stderr = new PassThrough()
  const written: string[] = []
  const proc = new EventEmitter() as unknown as FakeProcess
  proc.stdout = stdout
  proc.stdin = stdin
  proc.stderr = stderr
  proc.pid = 123
  proc.exitCode = null
  proc.killed = false
  proc.killSignals = []
  proc.written = written
  proc.kill = (signal?: string) => {
    proc.killed = true
    proc.killSignals.push(signal)
  }

  const send = (message: unknown): void => {
    const body = JSON.stringify(message)
    stdout.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`)
  }

  stdin.on('data', (chunk: Buffer) => {
    const text = chunk.toString('utf8')
    written.push(text)
    const parsed = parseLspFrame(text)
    for (const message of parsed.messages) {
      const record = message as { id?: unknown; method?: unknown }
      if (typeof record.id !== 'number' || typeof record.method !== 'string') continue
      const id = record.id
      const method = record.method
      if (method === 'initialize') {
        if (initialize === 'reply') {
          setTimeout(() => send({ jsonrpc: '2.0', id, result: {} }), initializeDelayMs)
        }
        continue
      }
      if (method === 'shutdown') {
        // Health checks are ignored so the timeout path is exercised.
        continue
      }
      if (replyToRequests) {
        setTimeout(() => send({ jsonrpc: '2.0', id, result: { contents: ['ok'] } }), 5)
      }
    }
  })

  return proc
}

async function waitFor(check: () => boolean, timeoutMs = 1_000): Promise<void> {
  const start = Date.now()
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error('Timed out waiting for condition.')
    await new Promise((resolve) => setTimeout(resolve, 2))
  }
}

function fastTimeouts(overrides: Partial<typeof DEFAULT_LSP_TIMEOUTS> = {}) {
  return {
    requestMs: 60,
    initializeMs: 80,
    healthCheckMs: 20,
    shutdownGraceMs: 10,
    restartDelayMs: 5,
    ...overrides
  }
}

describe('LspManager', () => {
  it('uses documented default timeouts in one place', () => {
    expect(DEFAULT_LSP_TIMEOUTS).toEqual({
      requestMs: 10_000,
      initializeMs: 30_000,
      healthCheckMs: 2_000,
      shutdownGraceMs: 1_000,
      restartDelayMs: 250
    })
  })

  it('completes the initialize handshake and reports ready', async () => {
    const spawnFn = vi.fn(() => createFakeServer() as never)

    const statuses: string[] = []
    const manager = new LspManager({
      onStatus: (event) => statuses.push(event.status),
      onDiagnostics: () => undefined,
      spawn: spawnFn as never
    })

    manager.start('typescript', '/tmp/project')
    await waitFor(() => statuses.includes('ready'))

    expect(spawnFn).toHaveBeenCalled()
    manager.dispose()
  })

  it('sends an encoded file URI as rootUri', async () => {
    const rootPath = mkdtempSync(join(tmpdir(), 'cometflow lsp root# '))
    try {
      const processes: FakeProcess[] = []
      const spawnFn = vi.fn(() => {
        const proc = createFakeServer()
        processes.push(proc)
        return proc as never
      })
      const manager = new LspManager({
        onStatus: () => undefined,
        onDiagnostics: () => undefined,
        spawn: spawnFn as never
      })

      manager.start('typescript', rootPath)

      const written = processes[0]?.written.join('') ?? ''
      const body = written.slice(written.indexOf('\r\n\r\n') + 4)
      const message = JSON.parse(body) as { method: string; params: { rootUri: string } }
      expect(message.method).toBe('initialize')
      expect(message.params.rootUri).toBe(pathToFileURL(rootPath).href)
      expect(message.params.rootUri).not.toMatch(/[ #]/)
      expect(message.params.rootUri.replace(/^file:\/\//, '')).not.toMatch(/\/\//)
      manager.dispose()
    } finally {
      rmSync(rootPath, { recursive: true, force: true })
    }
  })

  it('spawns the resolved server with the launch environment and verbatim Windows arguments', async () => {
    const processes: FakeProcess[] = []
    const spawnFn = vi.fn(() => {
      const proc = createFakeServer()
      processes.push(proc)
      return proc as never
    })
    const launch = {
      command: 'C:\\Windows\\System32\\cmd.exe',
      args: ['/d', '/s', '/c', '""C:\\Program Files\\Cometflow IDE\\resources\\server.cmd" "--stdio""'],
      env: { ELECTRON_RUN_AS_NODE: '1' },
      windowsVerbatimArguments: true
    }
    const manager = new LspManager({
      onStatus: () => undefined,
      onDiagnostics: () => undefined,
      spawn: spawnFn as never,
      resolveServer: () => launch
    })

    manager.start('typescript', '/tmp/project')
    await waitFor(() => manager.getStatus('typescript') === 'ready')

    expect(spawnFn).toHaveBeenCalledWith(
      launch.command,
      launch.args,
      expect.objectContaining({
        shell: false,
        windowsHide: true,
        windowsVerbatimArguments: true,
        env: expect.objectContaining({ ELECTRON_RUN_AS_NODE: '1' })
      })
    )
    manager.dispose()
  })

  it('reports a missing server and does not spawn when resolution returns null', async () => {
    const spawnFn = vi.fn()
    const statuses: string[] = []
    const messages: (string | undefined)[] = []
    const manager = new LspManager({
      onStatus: (event) => {
        statuses.push(event.status)
        messages.push(event.message)
      },
      onDiagnostics: () => undefined,
      spawn: spawnFn as never,
      resolveServer: () => null
    })

    manager.start('python', '/tmp/project')

    expect(statuses).toEqual(['starting', 'missing'])
    expect(messages[1]).toMatch(/not found/i)
    expect(spawnFn).not.toHaveBeenCalled()
  })

  it('does not restart a server that was stopped before its restart timer fired', async () => {
    const processes: FakeProcess[] = []
    const spawnFn = vi.fn(() => {
      const proc = createFakeServer()
      processes.push(proc)
      return proc as never
    })
    const manager = new LspManager({
      onStatus: () => undefined,
      onDiagnostics: () => undefined,
      spawn: spawnFn as never,
      timeouts: fastTimeouts({ restartDelayMs: 40 })
    })

    manager.start('typescript', '/tmp/project')
    const first = processes[0]
    first?.emit('exit', 1)
    manager.stop('typescript')
    await new Promise((resolve) => setTimeout(resolve, 120))

    expect(spawnFn).toHaveBeenCalledTimes(1)
  })

  it('rejects pending requests when the server is stopped', async () => {
    const processes: FakeProcess[] = []
    const spawnFn = vi.fn(() => {
      const proc = createFakeServer({ replyToRequests: false })
      processes.push(proc)
      return proc as never
    })
    const manager = new LspManager({
      onStatus: () => undefined,
      onDiagnostics: () => undefined,
      spawn: spawnFn as never,
      timeouts: fastTimeouts()
    })

    manager.start('typescript', '/tmp/project')
    await waitFor(() => manager.getStatus('typescript') === 'ready')
    const pending = manager.request('typescript', 'textDocument/hover', {})
    expect(manager.getPendingCount('typescript')).toBe(1)
    manager.stop('typescript')
    await expect(pending).rejects.toThrow(/stopped/i)
    expect(manager.getPendingCount('typescript')).toBe(0)
    await waitFor(() => processes[0]?.killed === true)
  })

  it('rejects pending requests when the server exits or crashes', async () => {
    const processes: FakeProcess[] = []
    const spawnFn = vi.fn(() => {
      const proc = createFakeServer({ replyToRequests: false })
      processes.push(proc)
      return proc as never
    })
    const manager = new LspManager({
      onStatus: () => undefined,
      onDiagnostics: () => undefined,
      spawn: spawnFn as never,
      timeouts: fastTimeouts({ requestMs: 5_000 })
    })

    manager.start('typescript', '/tmp/project')
    await waitFor(() => manager.getStatus('typescript') === 'ready')
    const pending = manager.request('typescript', 'textDocument/hover', {})
    processes[0]?.emit('exit', 3)
    await expect(pending).rejects.toThrow(/exited/i)
    expect(manager.getPendingCount('typescript')).toBe(0)
    manager.dispose()

    manager.start('typescript', '/tmp/project')
    await waitFor(() => manager.getStatus('typescript') === 'ready')
    const pendingOnError = manager.request('typescript', 'textDocument/hover', {})
    processes[processes.length - 1]?.emit('error', new Error('EPIPE'))
    await expect(pendingOnError).rejects.toThrow(/failed/i)
    expect(manager.getPendingCount('typescript')).toBe(0)
    manager.dispose()
  })

  it('rejects pending requests when the manager is disposed', async () => {
    const processes: FakeProcess[] = []
    const spawnFn = vi.fn(() => {
      const proc = createFakeServer({ replyToRequests: false })
      processes.push(proc)
      return proc as never
    })
    const manager = new LspManager({
      onStatus: () => undefined,
      onDiagnostics: () => undefined,
      spawn: spawnFn as never,
      timeouts: fastTimeouts({ requestMs: 5_000 })
    })

    manager.start('typescript', '/tmp/project')
    await waitFor(() => manager.getStatus('typescript') === 'ready')
    const pending = manager.request('typescript', 'textDocument/hover', {})
    manager.dispose()
    await expect(pending).rejects.toThrow(/stopped/i)
    expect(manager.getPendingCount('typescript')).toBe(0)
    expect(manager.getStatus('typescript')).toBeNull()
  })

  it('reports a crashed server when spawn keeps failing', async () => {
    const spawnFn = vi.fn(() => {
      const proc = createFakeServer()
      setTimeout(() => proc.emit('error', new Error('ENOENT')), 5)
      return proc as never
    })

    const statuses: string[] = []
    const manager = new LspManager({
      onStatus: (event) => statuses.push(event.status),
      onDiagnostics: () => undefined,
      spawn: spawnFn as never,
      timeouts: fastTimeouts({ restartDelayMs: 10 })
    })

    manager.start('python', '/tmp/project')
    await waitFor(() => statuses.includes('crashed'))
    manager.dispose()
  })

  it('rejects a request after the timeout, empties pending, degrades, and recovers on restart', async () => {
    const processes: FakeProcess[] = []
    const spawnFn = vi.fn(() => {
      // The first server answers initialize but never answers requests.
      const proc = createFakeServer({ replyToRequests: processes.length > 0 })
      processes.push(proc)
      return proc as never
    })
    const events: LspStatusEvent[] = []
    const manager = new LspManager({
      onStatus: (event) => events.push(event),
      onDiagnostics: () => undefined,
      spawn: spawnFn as never,
      timeouts: fastTimeouts({ requestMs: 30, healthCheckMs: 15, restartDelayMs: 5 })
    })

    manager.start('typescript', '/tmp/project')
    await waitFor(() => manager.getStatus('typescript') === 'ready')

    const timedOut = manager.request('typescript', 'textDocument/hover', {})
    const rejection = expect(timedOut).rejects.toBeInstanceOf(LspTimeoutError)
    await rejection
    await expect(timedOut).rejects.toMatchObject({
      name: 'LspTimeoutError',
      code: 'LSP_TIMEOUT',
      method: 'textDocument/hover',
      timeoutMs: 30
    })
    expect(manager.getPendingCount('typescript')).toBe(0)
    expect(events.some((event) => event.status === 'degraded')).toBe(true)
    expect(manager.getStatus('typescript')).toBe('degraded')

    // The wedged server is killed and a fresh server starts and becomes ready.
    await waitFor(() => processes.length === 2 && manager.getStatus('typescript') === 'ready')
    expect(processes[0]?.killed).toBe(true)
    expect(manager.getPendingCount('typescript')).toBe(0)

    // A second request works after the restart and no false timeout occurs.
    await expect(manager.request('typescript', 'textDocument/hover', {})).resolves.toEqual({ contents: ['ok'] })
    expect(manager.getPendingCount('typescript')).toBe(0)
    expect(events.filter((event) => event.status === 'timed-out')).toHaveLength(0)
    manager.dispose()
  })

  it('answers in time without a false timeout', async () => {
    const spawnFn = vi.fn(() => createFakeServer({ replyToRequests: true }) as never)
    const statuses: string[] = []
    const manager = new LspManager({
      onStatus: (event) => statuses.push(event.status),
      onDiagnostics: () => undefined,
      spawn: spawnFn as never,
      timeouts: fastTimeouts({ requestMs: 300 })
    })

    manager.start('typescript', '/tmp/project')
    await waitFor(() => manager.getStatus('typescript') === 'ready')
    await expect(manager.request('typescript', 'textDocument/completion', {})).resolves.toEqual({ contents: ['ok'] })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(manager.getPendingCount('typescript')).toBe(0)
    expect(statuses).not.toContain('degraded')
    expect(statuses).not.toContain('timed-out')
    manager.dispose()
  })

  it('surfaces an initialize timeout as a real timed-out status with no stuck pending map', async () => {
    const processes: FakeProcess[] = []
    const spawnFn = vi.fn(() => {
      // Every server instance accepts initialize and never replies.
      const proc = createFakeServer({ initialize: 'hang' })
      processes.push(proc)
      return proc as never
    })
    const events: LspStatusEvent[] = []
    const manager = new LspManager({
      onStatus: (event) => events.push(event),
      onDiagnostics: () => undefined,
      spawn: spawnFn as never,
      timeouts: fastTimeouts({ initializeMs: 20, restartDelayMs: 5 })
    })

    manager.start('typescript', '/tmp/project')
    await waitFor(() => manager.getStatus('typescript') === 'timed-out')
    expect(manager.getStatus('typescript')).toBe('timed-out')
    expect(manager.getPendingCount('typescript')).toBe(0)
    expect(events.some((event) => event.status === 'timed-out')).toBe(true)
    expect(events.some((event) => event.message?.includes('initialize'))).toBe(true)
    expect(processes.every((proc) => proc.killed)).toBe(true)
    manager.dispose()
  })
})
