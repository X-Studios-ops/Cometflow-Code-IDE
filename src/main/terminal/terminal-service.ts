import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import type { AppSettings } from '@shared/contracts'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  cleanTerminalText,
  detectRunCommands,
  MAX_TERMINAL_INPUT,
  resolveShellCandidates,
  terminalHelp,
  type RunCommand,
  type ShellCandidate,
  type TerminalCreateResult,
  type TerminalEvent
} from '@shared/terminal'

export type TerminalSpawner = (
  command: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv }
) => ChildProcessWithoutNullStreams

const spawnShell: TerminalSpawner = (command, args, options) =>
  spawn(command, args, {
    cwd: options.cwd,
    env: options.env,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    shell: false,
    // On macOS and Linux the shell leads its own process group, so stopping
    // the terminal can stop the commands that the shell started too.
    detached: process.platform !== 'win32'
  })

interface Session {
  id: string
  child: ChildProcessWithoutNullStreams
  shellLabel: string
  cwd: string
  root: string
  emit: (event: TerminalEvent) => void
  finished: boolean
}

export interface TerminalServiceOptions {
  getRoot: () => string | null
  getSettings?: () => Promise<AppSettings>
  /** Test seam for starting the shell program. */
  spawner?: TerminalSpawner
  platform?: string
  env?: NodeJS.ProcessEnv
}

/**
 * Runs real shells in the open folder. Each shell starts directly (never
 * through another shell), with its working folder fixed to the open folder.
 * Output and exit events go to the listener passed to `create`.
 */
export class TerminalService {
  private readonly sessions = new Map<string, Session>()
  private readonly spawner: TerminalSpawner
  private readonly platform: string
  private readonly env: NodeJS.ProcessEnv

  constructor(private readonly options: TerminalServiceOptions) {
    this.spawner = options.spawner ?? spawnShell
    this.platform = options.platform ?? process.platform
    this.env = options.env ?? process.env
  }

  async create(emit: (event: TerminalEvent) => void): Promise<TerminalCreateResult> {
    const root = this.options.getRoot()
    if (!root) {
      return {
        ok: false,
        id: null,
        shellLabel: null,
        cwd: null,
        message: 'Open a folder first to start a terminal in it.',
        helpUrl: null
      }
    }

    const candidates = resolveShellCandidates(this.platform, {
      SHELL: this.env.SHELL,
      COMSPEC: this.env.COMSPEC
    })

    try {
      const settings = await this.options.getSettings?.()
      const preferred = settings?.terminalShell?.trim()
      if (preferred) {
        const label = preferred.split(/[\\/]/).pop() ?? preferred
        candidates.unshift({ command: preferred, args: [], label })
      }
    } catch {
      // Fall back to automatic shell detection.
    }
    for (const candidate of candidates) {
      const child = await this.trySpawn(candidate, root)
      if (!child) continue

      const id = randomBytes(8).toString('hex')
      const session: Session = {
        id,
        child,
        shellLabel: candidate.label,
        cwd: root,
        root,
        emit,
        finished: false
      }
      this.sessions.set(id, session)

      child.stdout.on('data', (chunk: Buffer) => {
        if (!session.finished) emit({ id, type: 'data', text: cleanTerminalText(chunk.toString('utf8')) })
      })
      child.stderr.on('data', (chunk: Buffer) => {
        if (!session.finished) emit({ id, type: 'data', text: cleanTerminalText(chunk.toString('utf8')) })
      })
      // Writing to a shell that just exited must not crash the app.
      child.stdin.on('error', () => undefined)
      child.on('error', () => this.finish(session, null, 'The shell stopped because of an error.'))
      child.on('exit', (code) => {
        this.finish(session, code, null)
        // Background jobs can outlive the shell. Stop the rest of its group.
        this.killGroup(session, 'SIGKILL')
      })

      return { ok: true, id, shellLabel: candidate.label, cwd: root, message: null, helpUrl: null }
    }

    const help = terminalHelp(this.platform)
    return { ok: false, id: null, shellLabel: null, cwd: null, message: help.message, helpUrl: help.url }
  }

  /** Sends text to a shell's input. Returns false when the session is gone. */
  write(id: string, rawData: string): boolean {
    const session = this.sessions.get(id)
    if (!session || session.finished) return false
    const data = rawData.length > MAX_TERMINAL_INPUT ? rawData.slice(0, MAX_TERMINAL_INPUT) : rawData
    if (data.length === 0) return true
    try {
      session.child.stdin.write(data)
      return true
    } catch {
      return false
    }
  }

  /** Stops a shell and its child commands. */
  kill(id: string): void {
    const session = this.sessions.get(id)
    if (!session) return
    this.finish(session, null, 'Terminal stopped.')
    this.terminate(session)
  }

  /** Stops every shell, for example when the open folder changes or the app quits. */
  killAll(): void {
    for (const session of Array.from(this.sessions.values())) {
      this.finish(session, null, 'Terminal stopped.')
      this.terminate(session)
    }
    this.sessions.clear()
  }

  /** Project commands worth one click for the open folder. */
  async runCommands(): Promise<RunCommand[]> {
    const root = this.options.getRoot()
    if (!root) return []

    let names: string[]
    try {
      names = await readdir(root)
    } catch {
      return []
    }

    let packageScripts: string[] = []
    if (names.includes('package.json')) {
      try {
        const raw: unknown = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
        if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
          const scripts = (raw as { scripts?: unknown }).scripts
          if (typeof scripts === 'object' && scripts !== null && !Array.isArray(scripts)) {
            packageScripts = Object.keys(scripts as Record<string, unknown>)
          }
        }
      } catch {
        // A broken package.json simply offers no npm run commands.
      }
    }

    return detectRunCommands({
      mainPy: names.includes('main.py'),
      packageScripts,
      isWindows: this.platform === 'win32'
    })
  }

  private terminate(session: Session): void {
    const pid = session.child.pid
    if (this.platform === 'win32' && typeof pid === 'number') {
      // PowerShell and cmd start child programs; taskkill stops the whole tree.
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
    this.killGroup(session, 'SIGTERM')
    try {
      session.child.kill()
    } catch {
      // The process may already be gone.
    }
  }

  private killGroup(session: Session, signal: NodeJS.Signals): void {
    const pid = session.child.pid
    if (this.platform === 'win32' || typeof pid !== 'number') return
    try {
      process.kill(-pid, signal)
    } catch {
      // The process group is already gone, or the shell was not started detached.
    }
  }

  private finish(session: Session, exitCode: number | null, message: string | null): void {
    if (session.finished) return
    session.finished = true
    if (this.sessions.get(session.id) === session) this.sessions.delete(session.id)
    session.emit({ id: session.id, type: 'exit', exitCode, message })
  }

  private trySpawn(candidate: ShellCandidate, cwd: string): Promise<ChildProcessWithoutNullStreams | null> {
    return new Promise((resolvePromise) => {
      let child: ChildProcessWithoutNullStreams
      try {
        child = this.spawner(candidate.command, candidate.args, {
          cwd,
          env: { ...this.env, TERM: 'dumb', NO_COLOR: '1', PAGER: 'cat', GIT_PAGER: 'cat' }
        })
      } catch {
        resolvePromise(null)
        return
      }

      let settled = false
      const cleanup = (): void => {
        child.removeListener('spawn', onSpawn)
        child.removeListener('error', onError)
      }
      const onSpawn = (): void => {
        if (settled) return
        settled = true
        cleanup()
        resolvePromise(child)
      }
      const onError = (): void => {
        if (settled) return
        settled = true
        cleanup()
        resolvePromise(null)
      }
      child.once('spawn', onSpawn)
      child.once('error', onError)
    })
  }
}
