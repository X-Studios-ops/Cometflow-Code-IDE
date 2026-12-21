

export type DebugState = 'idle' | 'starting' | 'running' | 'paused' | 'stopped' | 'error'

export interface DebugEvent {
  type: 'state' | 'output' | 'stopped' | 'continued' | 'breakpoint' | 'error'
  state?: DebugState
  message?: string
  frame?: { id: string; name: string; path: string | null; line: number; column: number }
}

export interface DebugStartRequest {
  language: 'node' | 'python'
  program?: string | null
  args?: string[]
  cwd?: string | null
}

export interface DebugAdapter {
  start(request: DebugStartRequest, emit: (event: unknown) => void): Promise<void>
  pause(): Promise<void>
  continue(): Promise<void>
  stepOver(): Promise<void>
  stepInto(): Promise<void>
  stepOut(): Promise<void>
  stop(): Promise<void>
  setBreakpoints(path: string, lines: number[]): Promise<void>
  evaluate(expression: string, frameId?: string): Promise<string>
}

export class DebugService {
  private adapter: DebugAdapter | null = null
  private state: DebugState = 'idle'
  private emitFn: ((event: DebugEvent) => void) | null = null

  constructor(private readonly options: { getRoot: () => string | null; createAdapter: (language: DebugStartRequest['language']) => DebugAdapter }) {}

  async start(request: DebugStartRequest, emit: (event: DebugEvent) => void): Promise<void> {
    await this.stop()
    this.emitFn = emit
    this.state = 'starting'
    emit({ type: 'state', state: this.state })
    this.adapter = this.options.createAdapter(request.language)
    try {
      await this.adapter.start(request, (event) => {
        const debugEvent = event as DebugEvent
        if (debugEvent.state) this.state = debugEvent.state
        emit(debugEvent)
      })
      this.state = 'running'
      emit({ type: 'state', state: this.state })
    } catch (error) {
      this.state = 'error'
      emit({ type: 'error', message: error instanceof Error ? error.message : String(error) })
      emit({ type: 'state', state: this.state })
      await this.stop()
    }
  }

  async pause(): Promise<void> {
    await this.adapter?.pause()
    this.state = 'paused'
    this.emitFn?.({ type: 'state', state: this.state })
  }

  async continue(): Promise<void> {
    await this.adapter?.continue()
    this.state = 'running'
    this.emitFn?.({ type: 'state', state: this.state })
  }

  async stepOver(): Promise<void> { await this.adapter?.stepOver() }
  async stepInto(): Promise<void> { await this.adapter?.stepInto() }
  async stepOut(): Promise<void> { await this.adapter?.stepOut() }

  async stop(): Promise<void> {
    try { await this.adapter?.stop() } catch { /* ignore */ }
    this.adapter = null
    this.state = 'idle'
    this.emitFn?.({ type: 'state', state: this.state })
    this.emitFn = null
  }

  async setBreakpoints(path: string, lines: number[]): Promise<void> {
    await this.adapter?.setBreakpoints(path, lines)
  }

  async evaluate(expression: string, frameId?: string): Promise<string> {
    if (!this.adapter) return 'No active debug session.'
    return this.adapter.evaluate(expression, frameId)
  }

  getState(): DebugState { return this.state }
  dispose(): void { void this.stop() }
}

export function detectDebugpy(python: string): { available: boolean; command: string } {
  return { available: false, command: `${python} -m pip install debugpy` }
}
