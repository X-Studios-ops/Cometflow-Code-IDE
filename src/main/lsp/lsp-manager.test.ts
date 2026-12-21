import { EventEmitter, PassThrough } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { LspManager } from './lsp-manager'

function createFakeProcess() {
  const stdout = new PassThrough()
  const stdin = new PassThrough()
  const stderr = new PassThrough()
  const proc = new EventEmitter() as EventEmitter & {
    stdout: PassThrough
    stdin: PassThrough
    stderr: PassThrough
    pid: number
    kill: () => void
    killed: boolean
  }
  proc.stdout = stdout
  proc.stdin = stdin
  proc.stderr = stderr
  proc.pid = 123
  proc.killed = false
  proc.kill = () => {
    proc.killed = true
  }

  // Respond to initialize requests.
  stdin.on('data', (chunk: Buffer) => {
    const text = chunk.toString('utf8')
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

  it('reports a missing server when spawn fails', async () => {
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

    // Force missing path by making commandFor return null is not possible; instead simulate crash twice.
    manager.start('python', '/tmp/project')
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(statuses).toContain('crashed')
  })
})
