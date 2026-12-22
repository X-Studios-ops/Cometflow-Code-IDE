import { spawn } from 'node:child_process'

export interface DebugProcessStream {
  on(event: 'data', listener: (chunk: Buffer) => void): unknown
  off(event: 'data', listener: (chunk: Buffer) => void): unknown
}

export interface DebugProcess {
  stdout: DebugProcessStream | null
  stderr: DebugProcessStream | null
  on(event: 'exit', listener: (code: number | null) => void): unknown
  off(event: 'exit', listener: (code: number | null) => void): unknown
  kill(): unknown
}

export interface DebugSocket {
  onopen: (() => void) | null
  onerror: ((error: unknown) => void) | null
  onmessage: ((message: { data: unknown }) => void) | null
  close(): void
  send(data: string): void
}

export interface NodeDebugAdapterOptions {
  spawnProcess?: (program: string, args: string[], cwd: string) => DebugProcess
  connectSocket?: (url: string) => DebugSocket
  startTimeoutMs?: number
}

export class NodeDebugAdapter {
  private child: DebugProcess | null = null
  private socket: DebugSocket | null = null
  private messageId = 1
  private pendingStart: ((error: Error) => void) | null = null
  private readonly spawnProcess: (program: string, args: string[], cwd: string) => DebugProcess
  private readonly connectSocket: (url: string) => DebugSocket
  private readonly startTimeoutMs: number

  constructor(options: NodeDebugAdapterOptions = {}) {
    this.spawnProcess =
      options.spawnProcess ??
      ((program, args, cwd) =>
        spawn(process.execPath, ['--inspect-brk=0', program, ...args], {
          cwd,
          stdio: ['ignore', 'pipe', 'pipe']
        }) as unknown as DebugProcess)
    this.connectSocket = options.connectSocket ?? ((url) => new WebSocket(url) as unknown as DebugSocket)
    this.startTimeoutMs = options.startTimeoutMs ?? 10_000
  }

  async start(request: { program?: string | null; args?: string[]; cwd?: string | null }, emit: (event: unknown) => void): Promise<void> {
    const program = request.program
    if (!program) throw new Error('Choose a JavaScript or TypeScript file to debug.')
    this.child = this.spawnProcess(program, request.args ?? [], request.cwd ?? process.cwd())
    const child = this.child
    try {
      const url = await this.waitForInspectorUrl(child)
      const socket = this.connectSocket(url)
      this.socket = socket
      await this.waitForSocket(socket)
      socket.onmessage = (message) => {
        try {
          const payload = JSON.parse(String(message.data))
          if (payload.method === 'Debugger.paused') {
            emit({ type: 'stopped', state: 'paused', frame: this.mapFrame(payload.params) })
          }
          if (payload.method === 'Debugger.resumed') {
            emit({ type: 'continued', state: 'running' })
          }
        } catch {
          // Ignore malformed messages.
        }
      }
      this.send('Runtime.enable', {})
      this.send('Debugger.enable', {})
    } catch (error) {
      // Always release the process, socket, and timer when start fails.
      await this.stop()
      throw error
    }
  }

  private waitForInspectorUrl(child: DebugProcess): Promise<string> {
    return new Promise((resolve, reject) => {
      let buffer = ''
      let settled = false
      let timeout: ReturnType<typeof setTimeout> | null = null
      const cleanup = (): void => {
        if (timeout) clearTimeout(timeout)
        timeout = null
        child.stdout?.off('data', onData)
        child.stderr?.off('data', onData)
        child.off('exit', onExit)
        this.pendingStart = null
      }
      const settle = (action: () => void): void => {
        if (settled) return
        settled = true
        cleanup()
        action()
      }
      const fail = (error: Error): void => settle(() => reject(error))
      const onData = (chunk: Buffer): void => {
        if (settled) return
        buffer += chunk.toString('utf8')
        const match = buffer.match(/ws:\/\/[^\s]+/)
        if (match) settle(() => resolve(match[0]!))
      }
      const onExit = (code: number | null): void => {
        fail(new Error(`Node exited before debugging started (code ${code}).`))
      }
      timeout = setTimeout(() => {
        // start() calls stop() when this rejects, which kills the child once.
        fail(new Error('Timed out waiting for the Node inspector URL.'))
      }, this.startTimeoutMs)
      this.pendingStart = (error) => fail(error)
      child.stdout?.on('data', onData)
      child.stderr?.on('data', onData)
      child.on('exit', onExit)
    })
  }

  private waitForSocket(socket: DebugSocket): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false
      let timeout: ReturnType<typeof setTimeout> | null = null
      const cleanup = (): void => {
        if (timeout) clearTimeout(timeout)
        timeout = null
        socket.onopen = null
        socket.onerror = null
        this.pendingStart = null
      }
      const settle = (action: () => void): void => {
        if (settled) return
        settled = true
        cleanup()
        action()
      }
      const fail = (error: Error): void => settle(() => reject(error))
      socket.onopen = () => settle(() => resolve())
      socket.onerror = () => fail(new Error('Could not connect to the Node inspector.'))
      timeout = setTimeout(() => fail(new Error('Timed out connecting to the Node inspector.')), this.startTimeoutMs)
      this.pendingStart = (error) => fail(error)
    })
  }

  private mapFrame(params: unknown): { id: string; name: string; path: string | null; line: number; column: number } {
    const frames = (params as { callFrames?: Array<{ callFrameId?: string; functionName?: string; location?: { scriptId?: string; lineNumber?: number; columnNumber?: number } }> })?.callFrames
    const frame = frames?.[0]
    return {
      id: frame?.callFrameId ?? '0',
      name: frame?.functionName || '(anonymous)',
      path: frame?.location?.scriptId ? null : null,
      line: (frame?.location?.lineNumber ?? 0) + 1,
      column: (frame?.location?.columnNumber ?? 0) + 1
    }
  }

  private send(method: string, params: Record<string, unknown>): void {
    this.socket?.send(JSON.stringify({ id: this.messageId++, method, params }))
  }

  async pause(): Promise<void> { this.send('Debugger.pause', {}) }
  async continue(): Promise<void> { this.send('Debugger.resume', {}) }
  async stepOver(): Promise<void> { this.send('Debugger.stepOver', {}) }
  async stepInto(): Promise<void> { this.send('Debugger.stepInto', {}) }
  async stepOut(): Promise<void> { this.send('Debugger.stepOut', {}) }
  async stop(): Promise<void> {
    const abort = this.pendingStart
    this.pendingStart = null
    abort?.(new Error('Debug session stopped.'))
    try {
      this.send('Debugger.disable', {})
    } catch {
      // ignore
    }
    const socket = this.socket
    this.socket = null
    if (socket) {
      socket.onopen = null
      socket.onerror = null
      socket.onmessage = null
      try {
        socket.close()
      } catch {
        // The socket may already be closed.
      }
    }
    const child = this.child
    this.child = null
    if (child) {
      try {
        child.kill()
      } catch {
        // The process may already be gone.
      }
    }
  }
  async setBreakpoints(path: string, lines: number[]): Promise<void> {
    for (const line of lines) {
      this.send('Debugger.setBreakpointByUrl', { url: path, lineNumber: line - 1 })
    }
  }
  async evaluate(expression: string, frameId?: string): Promise<string> {
    if (frameId) {
      this.send('Debugger.evaluateOnCallFrame', { callFrameId: frameId, expression })
    } else {
      this.send('Runtime.evaluate', { expression })
    }
    return 'Evaluation sent.'
  }
}

export class PythonDebugAdapter {
  async start(request: { program?: string | null }, _emit: (event: unknown) => void): Promise<void> {
    // Detect debugpy first.
    const { spawnSync } = await import('node:child_process')
    const check = spawnSync('python3', ['-c', 'import debugpy'], { stdio: 'ignore' })
    if (check.status !== 0) {
      throw new Error('debugpy is not installed. Install it with: python3 -m pip install debugpy')
    }
    if (!request.program) throw new Error('Choose a Python file to debug.')
    // A full DAP client over stdio would go here. For now, report unsupported rather than fake a session.
    throw new Error('Python DAP over stdio is not wired in this build yet.')
  }
  async pause(): Promise<void> {}
  async continue(): Promise<void> {}
  async stepOver(): Promise<void> {}
  async stepInto(): Promise<void> {}
  async stepOut(): Promise<void> {}
  async stop(): Promise<void> {}
  async setBreakpoints(): Promise<void> {}
  async evaluate(): Promise<string> { return 'No active Python session.' }
}
