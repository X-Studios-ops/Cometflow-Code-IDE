import { spawn, type ChildProcess } from 'node:child_process'
import { detectPreviewUrl } from '@shared/web-tools'

export class PreviewService {
  private child: ChildProcess | null = null

  async start(command: string, cwd: string, emit: (event: unknown) => void): Promise<void> {
    await this.stop()
    if (!command.trim()) throw new Error('Enter a dev server command.')
    this.child = spawn(command, { cwd, shell: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let url: string | null = null
    const handle = (chunk: Buffer) => {
      const text = chunk.toString('utf8')
      emit({ type: 'output', text })
      const found = detectPreviewUrl(text)
      if (found && found !== url) {
        url = found
        emit({ type: 'url', url })
      }
    }
    this.child.stdout?.on('data', handle)
    this.child.stderr?.on('data', handle)
    this.child.on('exit', (code) => {
      emit({ type: 'exit', code })
      this.child = null
    })
    emit({ type: 'started' })
  }

  async stop(): Promise<void> {
    if (this.child) {
      this.child.kill()
      this.child = null
    }
  }

  dispose(): void { void this.stop() }
}