import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { detectPreviewUrl } from '@shared/web-tools'

export interface PreviewServiceOptions {
  /** Test seam for starting the dev server. */
  spawnImpl?: typeof spawn
}

export class PreviewService {
  private child: ChildProcess | null = null
  private readonly spawnImpl: typeof spawn

  constructor(options: PreviewServiceOptions = {}) {
    this.spawnImpl = options.spawnImpl ?? spawn
  }

  async start(command: string, cwd: string, emit: (event: unknown) => void): Promise<void> {
    await this.stop()
    if (!command.trim()) throw new Error('Enter a dev server command.')
    const child = this.spawnImpl(command, {
      cwd,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32'
    })
    this.child = child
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
    child.stdout?.on('data', handle)
    child.stderr?.on('data', handle)
    child.on('exit', (code) => {
      emit({ type: 'exit', code })
      // An old server that exits late must not forget the server that replaced it.
      if (this.child === child) this.child = null
    })
    child.on('error', () => {
      if (this.child === child) this.child = null
    })
    emit({ type: 'started' })
  }

  async stop(): Promise<void> {
    const child = this.child
    this.child = null
    if (!child) return
    this.stopChild(child)
  }

  private stopChild(child: ChildProcess): void {
    const pid = child.pid
    if (process.platform !== 'win32' && typeof pid === 'number') {
      try {
        process.kill(-pid, 'SIGTERM')
      } catch {
        // The process group is already gone.
      }
    }
    try {
      child.kill()
    } catch {
      // The process may already be gone.
    }
  }

  async saveScreenshot(base64: string, cwd: string): Promise<string> {
    const folder = join(cwd, 'screenshots')
    await mkdir(folder, { recursive: true })
    const file = join(folder, `screenshot-${Date.now()}.png`)
    await writeFile(file, Buffer.from(base64, 'base64'))
    return file
  }

  dispose(): void {
    void this.stop()
  }
}
