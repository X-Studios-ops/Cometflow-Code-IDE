import { spawn, type ChildProcessByStdio } from 'node:child_process'
import type { Readable } from 'node:stream'

/** Thrown when the `git` program itself cannot be started. */
export class GitMissingError extends Error {
  constructor() {
    super('Git is not installed or not found on PATH.')
    this.name = 'GitMissingError'
  }
}

/** Thrown when a git command runs longer than allowed and is stopped. */
export class GitTimeoutError extends Error {
  constructor() {
    super('Git took too long to answer and was stopped.')
    this.name = 'GitTimeoutError'
  }
}

export interface GitRunOptions {
  env?: NodeJS.ProcessEnv
  timeoutMs?: number
  /** Receives stderr chunks as they arrive, for progress reporting. */
  onStderr?: (chunk: string) => void
  maxStdoutBytes?: number
}

export interface GitRunResult {
  code: number
  stdout: string
  stderr: string
}

function toRunError(error: unknown): Error {
  const code = (error as NodeJS.ErrnoException | null)?.code
  if (code === 'ENOENT') return new GitMissingError()
  return error instanceof Error ? error : new Error(String(error))
}

/**
 * Runs the system `git` with an argument list. No shell is involved, so
 * arguments from the renderer can never be read as shell commands.
 */
export class GitRunner {
  constructor(readonly gitPath = 'git') {}

  run(cwd: string, args: string[], options: GitRunOptions = {}): Promise<GitRunResult> {
    const { env, timeoutMs = 60_000, onStderr, maxStdoutBytes = 16_000_000 } = options

    return new Promise<GitRunResult>((resolve, reject) => {
      let child: ChildProcessByStdio<null, Readable, Readable>
      try {
        child = spawn(this.gitPath, args, {
          cwd,
          env,
          shell: false,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe']
        })
      } catch (error) {
        reject(toRunError(error))
        return
      }

      let stdout = ''
      let stderr = ''
      let stdoutBytes = 0
      let stderrBytes = 0
      let settled = false

      const finish = (action: () => void): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        action()
      }

      const timer = setTimeout(() => {
        child.kill()
        finish(() => reject(new GitTimeoutError()))
      }, timeoutMs)

      child.stdout.setEncoding('utf8')
      child.stderr.setEncoding('utf8')

      child.stdout.on('data', (chunk: string) => {
        if (stdoutBytes >= maxStdoutBytes) return
        stdout += chunk
        stdoutBytes += Buffer.byteLength(chunk)
      })

      child.stderr.on('data', (chunk: string) => {
        onStderr?.(chunk)
        if (stderrBytes >= 512_000) return
        stderr += chunk
        stderrBytes += Buffer.byteLength(chunk)
      })

      child.on('error', (error) => {
        finish(() => reject(toRunError(error)))
      })

      child.on('close', (code) => {
        finish(() => resolve({ code: code ?? 1, stdout, stderr }))
      })
    })
  }
}
