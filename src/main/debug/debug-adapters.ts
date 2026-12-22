import { spawn, type ChildProcess } from 'node:child_process'

export class NodeDebugAdapter {
  private child: ChildProcess | null = null
  private socket: WebSocket | null = null
  private messageId = 1

  async start(request: { program?: string | null; args?: string[]; cwd?: string | null }, emit: (event: unknown) => void): Promise<void> {
    const program = request.program
    if (!program) throw new Error('Choose a JavaScript or TypeScript file to debug.')
    this.child = spawn(process.execPath, ['--inspect-brk=0', program, ...(request.args ?? [])], {
      cwd: request.cwd ?? process.cwd(),
      stdio: ['ignore', 'pipe', 'pipe']
    })
    const url = await this.waitForInspectorUrl(this.child)
    this.socket = new WebSocket(url)
    await new Promise<void>((resolve, reject) => {
      if (!this.socket) return reject(new Error('No socket'))
      this.socket.onopen = () => resolve()
      this.socket.onerror = (error) => reject(error)
    })
    this.socket.onmessage = (message) => {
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
  }

  private waitForInspectorUrl(child: ChildProcess): Promise<string> {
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
      }
      const fail = (error: Error): void => {
        if (settled) return
        settled = true
        cleanup()
        reject(error)
      }
      const onData = (chunk: Buffer): void => {
        if (settled) return
        buffer += chunk.toString('utf8')
        const match = buffer.match(/ws:\/\/[^\s]+/)
        if (match) {
          settled = true
          cleanup()
          resolve(match[0])
        }
      }
      const onExit = (code: number | null): void => {
        fail(new Error(`Node exited before debugging started (code ${code}).`))
      }
      timeout = setTimeout(() => {
        try {
          child.kill()
        } catch {
          // The process may already be gone.
        }
        fail(new Error('Timed out waiting for the Node inspector URL.'))
      }, 10_000)
      child.stdout?.on('data', onData)
      child.stderr?.on('data', onData)
      child.on('exit', onExit)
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
    try { this.send('Debugger.disable', {}) } catch { /* ignore */ }
    this.socket?.close()
    this.child?.kill()
    this.child = null
    this.socket = null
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
