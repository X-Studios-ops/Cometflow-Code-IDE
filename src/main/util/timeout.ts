import { spawn, type ChildProcess } from 'node:child_process'

export class TimeoutError extends Error {
  readonly code = 'TIMEOUT'
  readonly timeoutMs: number

  constructor(message: string, timeoutMs: number) {
    super(message)
    this.name = 'TimeoutError'
    this.timeoutMs = timeoutMs
  }
}

export const DEFAULT_FETCH_TIMEOUT_MS = 15_000
export const DEFAULT_CHILD_TIMEOUT_MS = 30_000

export async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string | URL,
  init: RequestInit = {},
  timeoutMs: number = DEFAULT_FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(url, { ...init, signal: controller.signal })
    return response
  } catch (error) {
    if (controller.signal.aborted) {
      throw new TimeoutError(`The request timed out after ${timeoutMs} ms.`, timeoutMs)
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

export interface RunChildOptions {
  cwd?: string
  input?: string
  shell?: boolean
  env?: NodeJS.ProcessEnv
  windowsHide?: boolean
}

export interface RunChildResult {
  stdout: string
  stderr: string
  code: number | null
  signal: NodeJS.Signals | null
  timedOut: boolean
  error: Error | null
}

export function runChildProcess(
  command: string,
  args: string[],
  options: RunChildOptions = {},
  timeoutMs: number = DEFAULT_CHILD_TIMEOUT_MS,
  onChunk?: (chunk: string, stream: 'stdout' | 'stderr') => void
): Promise<RunChildResult> {
  return new Promise((resolve) => {
    const child: ChildProcess = spawn(command, args, {
      cwd: options.cwd,
      shell: options.shell ?? false,
      env: options.env,
      windowsHide: options.windowsHide ?? true,
      stdio: ['pipe', 'pipe', 'pipe']
    })

    let stdout = ''
    let stderr = ''
    let timedOut = false
    let settled = false
    let forceKillTimer: NodeJS.Timeout | undefined

    const killTree = (signal: NodeJS.Signals): void => {
      const pid = child.pid
      if (process.platform === 'win32' && typeof pid === 'number') {
        try {
          const killer = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], {
            stdio: 'ignore',
            windowsHide: true,
            shell: false
          })
          killer.on('error', () => undefined)
        } catch {
          // Fall back to child.kill below.
        }
      }
      if (process.platform !== 'win32' && typeof pid === 'number') {
        try {
          process.kill(-pid, signal)
        } catch {
          // The process group is already gone.
        }
      }
      try {
        child.kill(signal)
      } catch {
        // The process may already be gone.
      }
    }

    const timer = setTimeout(() => {
      timedOut = true
      killTree('SIGTERM')
      forceKillTimer = setTimeout(() => {
        try {
          child.kill('SIGKILL')
        } catch {
          // The process may already be gone.
        }
      }, 1_000)
      forceKillTimer.unref()
    }, timeoutMs)

    child.stdout?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8')
      stdout += text
      onChunk?.(text, 'stdout')
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8')
      stderr += text
      onChunk?.(text, 'stderr')
    })
    child.on('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (forceKillTimer) clearTimeout(forceKillTimer)
      resolve({ stdout, stderr, code: null, signal: null, timedOut, error })
    })
    child.on('close', (code, signal) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (forceKillTimer) clearTimeout(forceKillTimer)
      resolve({ stdout, stderr, code, signal, timedOut, error: null })
    })

    if (options.input !== undefined) {
      try {
        child.stdin?.write(options.input)
        child.stdin?.end()
      } catch {
        // Ignore write errors; the close handler reports the failure.
      }
    } else {
      try {
        child.stdin?.end()
      } catch {
        // Ignore.
      }
    }
  })
}
