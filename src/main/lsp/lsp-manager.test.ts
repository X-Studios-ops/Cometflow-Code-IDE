import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { EventEmitter, PassThrough } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { LspManager } from './lsp-manager'

function createFakeProcess() {
  const stdout = new PassThrough()
  const stdin = new PassThrough()
  const stderr = new PassThrough()
  const written: string[] = []
  const proc = new EventEmitter() as EventEmitter & {
    stdout: PassThrough
    stdin: PassThrough
    stderr: PassThrough
    pid: number
    kill: () => void
    killed: boolean
    written: string[]
  }
  proc.stdout = stdout
  proc.stdin = stdin
  proc.stderr = stderr
  proc.pid = 123
  proc.killed = false
  proc.written = written
  proc.kill = () => {
    proc.killed = true
  }

  // Respond to initialize requests.
  stdin.on('data', (chunk: Buffer) => {
    const text = chunk.toString('utf8')
    written.push(text)
    const match = text.match(/"id":(\d+)/)
    if (text.includes('"method":"initialize"') && match) {
      const id = Number(match[1])
      setTimeout(() => {
        stdout.write(
          `Content-Length: ${Buffer.byteLength(JSON.stringify({ jsonrpc: '2.0', id, result: {} }))}\r\n\r\n${JSON.stringify({
            jsonrpc: '2.0',
            id,
            result: {}
          })}`
        )
      }, 10)
    }
  })

  return proc
}

describe('LspManager', () => {
  it('completes the initialize handshake and reports ready', async () => {
    const processes: ReturnType<typeof createFakeProcess>[] = []
    const spawnFn = vi.fn(() => {
      const proc = createFakeProcess()
      processes.push(proc)
      return proc as never
    })

    const statuses: string[] = []
    const manager = new LspManager({
      onStatus: (event) => statuses.push(event.status),
      onDiagnostics: () => undefined,
      spawn: spawnFn as never
    })

    manager.start('typescript', '/tmp/project')
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(statuses).toContain('ready')
    expect(spawnFn).toHaveBeenCalled()
  })

  it('sends an encoded file URI as rootUri', async () => {
    const rootPath = mkdtempSync(join(tmpdir(), 'cometflow lsp root# '))
    try {
      const processes: ReturnType<typeof createFakeProcess>[] = []
      const spawnFn = vi.fn(() => {
        const proc = createFakeProcess()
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
      manager.stop('typescript')
    } finally {
      rmSync(rootPath, { recursive: true, force: true })
    }
  })

  it('spawns the resolved server with the launch environment and verbatim Windows arguments', async () => {
    const processes: ReturnType<typeof createFakeProcess>[] = []
    const spawnFn = vi.fn(() => {
      const proc = createFakeProcess()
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
    await new Promise((resolve) => setTimeout(resolve, 50))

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
    manager.stop('typescript')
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
    const processes: ReturnType<typeof createFakeProcess>[] = []
    const spawnFn = vi.fn(() => {
      const proc = createFakeProcess()
      processes.push(proc)
      return proc as never
    })
    const manager = new LspManager({
      onStatus: () => undefined,
      onDiagnostics: () => undefined,
      spawn: spawnFn as never
    })

    manager.start('typescript', '/tmp/project')
    const first = processes[0]
    // Crash right away, which schedules a restart in 250 ms.
    first?.emit('exit', 1)
    manager.stop('typescript')
    await new Promise((resolve) => setTimeout(resolve, 800))

    expect(spawnFn).toHaveBeenCalledTimes(1)
    expect(first?.listenerCount('exit')).toBeGreaterThan(0)
  })

  it('rejects pending requests when the server is stopped', async () => {
    const processes: ReturnType<typeof createFakeProcess>[] = []
    const spawnFn = vi.fn(() => {
      const proc = createFakeProcess()
      processes.push(proc)
      return proc as never
    })
    const manager = new LspManager({
      onStatus: () => undefined,
      onDiagnostics: () => undefined,
      spawn: spawnFn as never
    })

    manager.start('typescript', '/tmp/project')
    await new Promise((resolve) => setTimeout(resolve, 50))
    const pending = manager.request('typescript', 'textDocument/hover', {})
    manager.stop('typescript')
    await expect(pending).rejects.toThrow(/stopped/i)
  })

  it('reports a crashed server when spawn keeps failing', async () => {
    const spawnFn = vi.fn(() => {
      const proc = createFakeProcess()
      setTimeout(() => proc.emit('error', new Error('ENOENT')), 5)
      return proc as never
    })

    const statuses: string[] = []
    const manager = new LspManager({
      onStatus: (event) => statuses.push(event.status),
      onDiagnostics: () => undefined,
      spawn: spawnFn as never
    })

    manager.start('python', '/tmp/project')
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(statuses).toContain('crashed')
  })
})
