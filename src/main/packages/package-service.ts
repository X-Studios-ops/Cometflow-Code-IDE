import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import {
  buildPackageCommand,
  NODE_HELP,
  packageActionDone,
  packageActionRunning,
  parsePackageJsonDependencies,
  parsePipListJson,
  PYTHON_HELP,
  validatePackageName,
  type EcosystemStatus,
  type PackageJobEvent,
  type PackageJobPayload,
  type PackageJobRequest,
  type PackagesListing
} from '@shared/packages'
import { cleanTerminalText } from '@shared/terminal'

export interface ToolRunResult {
  code: number | null
  stdout: string
  stderr: string
  /** Node error code such as ENOENT when the program could not start. */
  errorCode: string | null
  timedOut: boolean
}

export interface ToolRunOptions {
  cwd?: string | undefined
  timeoutMs: number
  onOutput?: (stream: 'stdout' | 'stderr', text: string) => void
}

export type ToolRunner = (command: string, args: string[], options: ToolRunOptions) => Promise<ToolRunResult>

const PROBE_TIMEOUT_MS = 15_000
const LIST_TIMEOUT_MS = 60_000
const JOB_TIMEOUT_MS = 10 * 60_000
const MAX_OUTPUT_CHARS = 200_000

/** Runs pip or npm directly, without a shell, and streams cleaned output. */
export const spawnToolRunner: ToolRunner = (command, args, options) =>
  new Promise<ToolRunResult>((resolvePromise) => {
    let child: ChildProcess
    try {
      child = spawn(command, args, {
        cwd: options.cwd,
        env: { ...process.env, NO_COLOR: '1', LC_ALL: 'C', LANG: 'C', FORCE_COLOR: '0' },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        shell: false
      })
    } catch (error) {
      resolvePromise({
        code: null,
        stdout: '',
        stderr: error instanceof Error ? error.message : '',
        errorCode: 'ENOENT',
        timedOut: false
      })
      return
    }

    let settled = false
    let stdout = ''
    let stderr = ''
    let errorCode: string | null = null
    let timedOut = false

    const finish = (code: number | null): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolvePromise({ code: errorCode ? null : code, stdout, stderr, errorCode, timedOut })
    }

    const timer = setTimeout(() => {
      timedOut = true
      child.kill()
    }, options.timeoutMs)

    const collect = (stream: 'stdout' | 'stderr') => (chunk: Buffer): void => {
      const text = cleanTerminalText(chunk.toString('utf8'))
      if (stream === 'stdout') {
        if (stdout.length < MAX_OUTPUT_CHARS) stdout += text
      } else if (stderr.length < MAX_OUTPUT_CHARS) {
        stderr += text
      }
      options.onOutput?.(stream, text)
    }
    child.stdout?.on('data', collect('stdout'))
    child.stderr?.on('data', collect('stderr'))
    child.on('error', (error: NodeJS.ErrnoException) => {
      errorCode = error.code ?? 'ERROR'
      finish(null)
    })
    child.on('close', (code) => finish(code))
  })

function firstMeaningfulLine(text: string, maxLength = 220): string {
  for (const line of cleanTerminalText(text).split('\n')) {
    const clean = line.trim()
    if (clean.length > 0) return clean.length > maxLength ? `${clean.slice(0, maxLength)}…` : clean
  }
  return ''
}

function pythonStatusBase(): Pick<EcosystemStatus, 'ecosystem' | 'manager' | 'packages' | 'helpText' | 'helpUrl' | 'note'> {
  return { ecosystem: 'python', manager: 'pip', packages: [], helpText: '', helpUrl: '', note: null }
}

function nodeStatusBase(): Pick<EcosystemStatus, 'ecosystem' | 'manager' | 'packages' | 'helpText' | 'helpUrl' | 'note'> {
  return { ecosystem: 'node', manager: 'npm', packages: [], helpText: '', helpUrl: '', note: null }
}

export interface PackageServiceOptions {
  getRoot: () => string | null
  /** Test seam for running pip and npm. */
  runner?: ToolRunner
  platform?: string
}

/**
 * Lists and changes Python packages (pip) and Node packages (package.json,
 * npm) for the open folder. pip and npm run directly, never through a shell.
 * When a tool is missing the result says so with install instructions.
 */
export class PackageService {
  private readonly runner: ToolRunner
  private readonly platform: string
  private busy = false

  constructor(private readonly options: PackageServiceOptions) {
    this.runner = options.runner ?? spawnToolRunner
    this.platform = options.platform ?? process.platform
  }

  async list(): Promise<PackagesListing> {
    const root = this.options.getRoot()
    const [python, node] = await Promise.all([this.listPython(root), this.listNode(root)])
    return { python, node, projectName: root ? basename(root) : null }
  }

  /**
   * Starts one install, uninstall, or upgrade job. Only one job runs at a
   * time. Results and output arrive through `onEvent`; the returned job id
   * matches every event of this job.
   */
  startJob(request: PackageJobRequest, onEvent: (event: PackageJobEvent) => void): { jobId: string } {
    const jobId = randomBytes(8).toString('hex')
    const emit = (event: PackageJobPayload): void => {
      onEvent({ jobId, ...event })
    }

    const name = request.name.trim()
    const nameError = validatePackageName(request.ecosystem, name)
    if (nameError) {
      emit({ type: 'done', ok: false, message: nameError })
      return { jobId }
    }
    if (this.busy) {
      emit({
        type: 'done',
        ok: false,
        message: 'Another package job is still running. Wait for it to finish, then try again.'
      })
      return { jobId }
    }

    this.busy = true
    void this.executeJob(request, name, emit).finally(() => {
      this.busy = false
    })
    return { jobId }
  }

  private async executeJob(
    request: PackageJobRequest,
    name: string,
    emit: (event: PackageJobPayload) => void
  ): Promise<void> {
    const root = this.options.getRoot()
    try {
      let pythonCommand: string | undefined
      if (request.ecosystem === 'python') {
        const python = await this.detectPython()
        if (!python.found) {
          emit({ type: 'done', ok: false, message: PYTHON_HELP.missing.text })
          return
        }
        pythonCommand = python.command
      } else {
        if (!root) {
          emit({ type: 'done', ok: false, message: 'Open a folder first to install Node packages.' })
          return
        }
        const npm = await this.detectNpm()
        if (!npm.found) {
          emit({ type: 'done', ok: false, message: NODE_HELP.missing.text })
          return
        }
      }

      const { command, args } = buildPackageCommand(
        request.ecosystem,
        request.action,
        name,
        this.platform,
        pythonCommand
      )
      emit({ type: 'started', message: packageActionRunning(request.action, name) })

      const result = await this.runner(command, args, {
        cwd: root ?? undefined,
        timeoutMs: JOB_TIMEOUT_MS,
        onOutput: (stream, text) => emit({ type: 'output', stream, text })
      })

      if (result.errorCode) {
        emit({
          type: 'done',
          ok: false,
          message: request.ecosystem === 'python' ? PYTHON_HELP.missing.text : NODE_HELP.missing.text
        })
        return
      }
      if (result.timedOut) {
        emit({ type: 'done', ok: false, message: `${packageActionRunning(request.action, name)} took too long and was stopped.` })
        return
      }
      if (result.code === 0) {
        emit({ type: 'done', ok: true, message: packageActionDone(request.action, name) })
        return
      }

      const detail = firstMeaningfulLine(result.stderr) || firstMeaningfulLine(result.stdout)
      emit({
        type: 'done',
        ok: false,
        message: `Could not ${request.action} ${name} (exit code ${result.code ?? 'unknown'}).${detail ? ` ${detail}` : ' Read the output above for the reason.'}`
      })
    } catch (error) {
      emit({
        type: 'done',
        ok: false,
        message: error instanceof Error ? error.message : `Could not ${request.action} ${name}.`
      })
    }
  }

  private async listPython(root: string | null): Promise<EcosystemStatus> {
    const base = pythonStatusBase()
    const python = await this.detectPython()
    if (!python.found) {
      return {
        ...base,
        available: false,
        error: PYTHON_HELP.missing.text,
        helpText: PYTHON_HELP.missing.text,
        helpUrl: PYTHON_HELP.missing.url
      }
    }

    const result = await this.runner(python.command, ['-m', 'pip', 'list', '--format=json'], {
      cwd: root ?? undefined,
      timeoutMs: LIST_TIMEOUT_MS
    })
    if (result.errorCode) {
      return {
        ...base,
        available: false,
        error: PYTHON_HELP.missing.text,
        helpText: PYTHON_HELP.missing.text,
        helpUrl: PYTHON_HELP.missing.url
      }
    }
    if (result.code !== 0) {
      const output = `${result.stderr}\n${result.stdout}`
      if (/no module named pip/i.test(output)) {
        return {
          ...base,
          available: false,
          error: PYTHON_HELP.pip.text,
          helpText: PYTHON_HELP.pip.text,
          helpUrl: PYTHON_HELP.pip.url
        }
      }
      const detail = firstMeaningfulLine(result.stderr) || firstMeaningfulLine(result.stdout)
      const message = `pip could not list the installed packages.${detail ? ` ${detail}` : ''}`
      return {
        ...base,
        available: false,
        error: message,
        helpText: PYTHON_HELP.pip.text,
        helpUrl: PYTHON_HELP.pip.url
      }
    }

    const parsed = parsePipListJson(result.stdout)
    if (parsed.error) {
      return {
        ...base,
        available: false,
        error: parsed.error,
        helpText: 'Check that pip is installed and up to date, then refresh.',
        helpUrl: PYTHON_HELP.pip.url
      }
    }
    return { ...base, available: true, error: null, packages: parsed.packages }
  }

  private async listNode(root: string | null): Promise<EcosystemStatus> {
    const base = nodeStatusBase()
    const npm = await this.detectNpm()
    if (!npm.found) {
      return {
        ...base,
        available: false,
        error: NODE_HELP.missing.text,
        helpText: NODE_HELP.missing.text,
        helpUrl: NODE_HELP.missing.url
      }
    }
    if (!root) {
      return { ...base, available: true, error: null, note: 'Open a folder to see its Node packages.' }
    }

    let text: string
    try {
      text = await readFile(join(root, 'package.json'), 'utf8')
    } catch {
      return { ...base, available: true, error: null, note: 'This folder has no package.json, so it has no Node packages.' }
    }
    const parsed = parsePackageJsonDependencies(text)
    if (parsed.error) {
      return { ...base, available: true, error: parsed.error, note: null }
    }
    return { ...base, available: true, error: null, packages: parsed.packages }
  }

  private async detectPython(): Promise<{ command: string; found: boolean }> {
    const candidates = this.platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python']
    for (const command of candidates) {
      const result = await this.runner(command, ['--version'], { timeoutMs: PROBE_TIMEOUT_MS })
      if (!result.errorCode && result.code === 0) return { command, found: true }
    }
    return { command: this.platform === 'win32' ? 'python' : 'python3', found: false }
  }

  private async detectNpm(): Promise<{ command: string; found: boolean }> {
    const command = this.platform === 'win32' ? 'npm.cmd' : 'npm'
    const result = await this.runner(command, ['--version'], { timeoutMs: PROBE_TIMEOUT_MS })
    if (!result.errorCode && result.code === 0) return { command, found: true }
    return { command, found: false }
  }
}
