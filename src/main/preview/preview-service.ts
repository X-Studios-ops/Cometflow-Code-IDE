import { spawn, type ChildProcess } from 'node:child_process'
import { watch as fsWatch, type FSWatcher } from 'node:fs'
import { mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises'
import http from 'node:http'
import { join, resolve } from 'node:path'
import { detectPreviewUrl } from '@shared/web-tools'
import { isContainedPath, normalizeRealPath } from '../security/path-containment'

export interface PreviewServiceOptions {
  /** Test seam for starting the dev server. */
  spawnImpl?: typeof spawn
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
}

function mimeFor(filePath: string): string {
  const dot = filePath.lastIndexOf('.')
  const ext = dot >= 0 ? filePath.slice(dot).toLowerCase() : ''
  return MIME_TYPES[ext] ?? 'application/octet-stream'
}

export class PreviewService {
  private child: ChildProcess | null = null
  private readonly spawnImpl: typeof spawn
  private staticServer: http.Server | null = null
  private watcher: FSWatcher | null = null

  constructor(options: PreviewServiceOptions = {}) {
    this.spawnImpl = options.spawnImpl ?? spawn
  }

  async start(command: string, cwd: string, emit: (event: unknown) => void): Promise<void> {
    await this.stop()
    if (!command.trim()) {
      await this.serveStatic(cwd, emit)
      return
    }
    const root = resolve(cwd || process.cwd())
    const child = this.spawnImpl(command, {
      cwd: root,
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
      if (this.child === child) this.child = null
    })
    child.on('error', (error: Error) => {
      emit({ type: 'error', message: error.message })
      if (this.child === child) this.child = null
    })
    this.startWatching(root, emit)
    emit({ type: 'started' })
  }

  async serveStatic(cwd?: string, emit?: (event: unknown) => void): Promise<string> {
    const emitFn = emit ?? (() => undefined)
    await this.stop()
    const root = resolve(cwd || process.cwd())
    let realRoot: string
    try {
      realRoot = normalizeRealPath(await realpath(root))
    } catch {
      // A missing root cannot serve files; keep the resolved path so checks are lexical.
      realRoot = root
    }
    const server = http.createServer(async (req, res) => {
      const forbid = () => {
        res.statusCode = 403
        res.setHeader('Content-Type', 'text/plain; charset=utf-8')
        res.end('Forbidden')
      }
      try {
        const rawPath = (req.url ?? '/').split('?')[0] || '/'
        let decoded = '/'
        try {
          decoded = decodeURIComponent(rawPath)
        } catch {
          decoded = rawPath
        }
        if (decoded.includes('\0')) {
          forbid()
          return
        }
        const requested = decoded === '/' ? '/index.html' : decoded
        const filePath = resolve(root, '.' + requested)
        if (!isContainedPath(root, filePath)) {
          forbid()
          return
        }
        let target = filePath
        try {
          const info = await stat(target)
          if (info.isDirectory()) target = join(target, 'index.html')
        } catch {
          // Fall through to the real-path check, which will 404.
        }
        // Resolve symlinks and junctions, then check the real target against the
        // real root. Read from the real target so the link cannot change after the check.
        let realTarget: string
        try {
          realTarget = normalizeRealPath(await realpath(target))
        } catch {
          res.statusCode = 404
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          res.end('Not found')
          return
        }
        if (!isContainedPath(realRoot, realTarget)) {
          forbid()
          return
        }
        const info = await stat(realTarget)
        if (!info.isFile()) {
          res.statusCode = 404
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          res.end('Not found')
          return
        }
        const data = await readFile(realTarget)
        res.statusCode = 200
        res.setHeader('Content-Type', mimeFor(realTarget))
        res.end(data)
      } catch {
        res.statusCode = 404
        res.setHeader('Content-Type', 'text/plain; charset=utf-8')
        res.end('Not found')
      }
    })
    await new Promise<void>((resolvePromise, rejectPromise) => {
      server.once('error', rejectPromise)
      server.listen(0, '127.0.0.1', () => {
        server.off('error', rejectPromise)
        resolvePromise()
      })
    })
    const address = server.address()
    const port = typeof address === 'object' && address ? address.port : 0
    const url = `http://localhost:${port}/`
    this.staticServer = server
    this.startWatching(root, emitFn)
    emitFn({ type: 'started' })
    emitFn({ type: 'url', url })
    return url
  }

  async startStatic(cwd?: string, emit?: (event: unknown) => void): Promise<string> {
    return this.serveStatic(cwd, emit)
  }

  async serve(cwd?: string, emit?: (event: unknown) => void): Promise<string> {
    return this.serveStatic(cwd, emit)
  }

  async stop(): Promise<void> {
    const child = this.child
    this.child = null
    if (child) this.stopChild(child)

    const server = this.staticServer
    this.staticServer = null
    if (server) {
      await new Promise<void>((resolvePromise) => {
        try {
          server.closeAllConnections?.()
        } catch {
          // Ignore.
        }
        server.close(() => resolvePromise())
      })
    }

    this.stopWatching()
  }

  async stopStatic(): Promise<void> {
    await this.stop()
  }

  async closeStatic(): Promise<void> {
    await this.stop()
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

  private startWatching(root: string, emit: (event: unknown) => void): void {
    this.stopWatching()
    try {
      const watcher = fsWatch(root, { recursive: true }, (_event, filename) => {
        if (!filename) return
        const normalized = String(filename).replace(/\\/g, '/')
        if (/(^|\/)(node_modules|\.git|dist|build|out|screenshots)(\/|$)/.test(normalized)) return
        emit({ type: 'change', path: normalized })
      })
      watcher.on('error', () => undefined)
      this.watcher = watcher
    } catch {
      // Watching is optional; preview still works without it.
    }
  }

  private stopWatching(): void {
    if (this.watcher) {
      try {
        this.watcher.close()
      } catch {
        // Ignore.
      }
      this.watcher = null
    }
  }

  async saveScreenshot(base64: string, cwd: string): Promise<string> {
    const workspace = resolve(cwd || process.cwd())
    let realWorkspace: string
    try {
      realWorkspace = normalizeRealPath(await realpath(workspace))
    } catch {
      throw new Error('The workspace folder no longer exists.')
    }
    const folder = join(workspace, 'screenshots')
    await mkdir(folder, { recursive: true })
    const realFolder = normalizeRealPath(await realpath(folder))
    if (!isContainedPath(realWorkspace, realFolder)) {
      throw new Error('The screenshots folder is outside the workspace.')
    }
    const file = join(realFolder, `screenshot-${Date.now()}.png`)
    await writeFile(file, Buffer.from(base64, 'base64'))
    return file
  }

  dispose(): void {
    void this.stop()
  }
}
