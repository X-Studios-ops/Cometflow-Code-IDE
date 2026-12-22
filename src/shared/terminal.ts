/**
 * Pure helpers for the integrated terminal: shell choices per platform, run
 * command detection for the open folder, and escape-sequence cleanup.
 */

export interface RunCommand {
  id: string
  /** Short button text, for example `npm run dev`. */
  label: string
  /** The exact command line sent to the shell. */
  command: string
  /** Where the command comes from, for example the package.json script name. */
  description: string
}

export interface TerminalCreateResult {
  ok: boolean
  /** Session id when the shell started, otherwise null. */
  id: string | null
  /** Friendly shell name, for example PowerShell or bash. */
  shellLabel: string | null
  /** Absolute working folder of the shell. */
  cwd: string | null
  /** Clear message when the shell could not start. */
  message: string | null
  /** Download or help link shown when the shell is missing. */
  helpUrl: string | null
}

export type TerminalEvent =
  | { id: string; type: 'data'; text: string }
  | { id: string; type: 'exit'; exitCode: number | null; message: string | null }

export interface ShellCandidate {
  /** Program to start. */
  command: string
  /** Arguments for the program. */
  args: string[]
  /** Friendly label shown in the terminal tab. */
  label: string
}

export const MAX_TERMINAL_INPUT = 8_192
export const MAX_RUN_COMMANDS = 6
export const MAX_TERMINAL_OUTPUT_CHARS = 200_000

/** Adds shell output to a scrollback buffer and drops the oldest text past the cap. */
export function appendTerminalOutput(
  current: string,
  text: string,
  maxChars = MAX_TERMINAL_OUTPUT_CHARS
): string {
  const next = current + text
  if (next.length <= maxChars) return next
  return `… earlier output was dropped …\n${next.slice(next.length - maxChars)}`
}

/**
 * Shells to try in order. Windows prefers PowerShell (the default on Windows
 * 10 and 11), then falls back to the Command Prompt from COMSPEC. macOS and
 * Linux use the user's shell, then bash or sh.
 */
export function resolveShellCandidates(
  platform: string,
  env: { SHELL?: string | undefined; COMSPEC?: string | undefined }
): ShellCandidate[] {
  if (platform === 'win32') {
    const candidates: ShellCandidate[] = [
      { command: 'powershell.exe', args: ['-NoLogo', '-NoProfile'], label: 'PowerShell' }
    ]
    const comspec = env.COMSPEC && /^[A-Za-z]:\\/.test(env.COMSPEC) ? env.COMSPEC : 'cmd.exe'
    candidates.push({ command: comspec, args: ['/Q', '/K'], label: 'Command Prompt' })
    return candidates
  }

  const candidates: ShellCandidate[] = []
  const userShell = env.SHELL
  if (userShell && userShell.startsWith('/') && /^\/[\w./-]+$/.test(userShell)) {
    candidates.push({ command: userShell, args: [], label: userShell.slice(userShell.lastIndexOf('/') + 1) })
  }
  const defaults = platform === 'darwin' ? ['/bin/zsh', '/bin/bash', '/bin/sh'] : ['/bin/bash', '/bin/sh']
  for (const shell of defaults) {
    const label = shell.slice(shell.lastIndexOf('/') + 1)
    if (!candidates.some((candidate) => candidate.command === shell)) {
      candidates.push({ command: shell, args: [], label })
    }
  }
  return candidates
}

/** Where to send the user when no shell could be started. */
export function terminalHelp(platform: string): { message: string; url: string } {
  if (platform === 'win32') {
    return {
      message: 'Windows PowerShell and the Command Prompt could not be started. Check that PowerShell is installed and allowed by your system policy.',
      url: 'https://learn.microsoft.com/powershell/scripting/install/installing-powershell-on-windows'
    }
  }
  return {
    message: 'No shell could be started. Check that bash or sh is installed and can run on this computer.',
    url: 'https://www.gnu.org/software/bash/'
  }
}

/**
 * Finds commands worth one-click running in the open folder: npm scripts from
 * package.json and `python main.py` when a main.py sits at the top level.
 */
export function detectRunCommands(input: {
  mainPy: boolean
  packageScripts: string[]
  isWindows: boolean
}): RunCommand[] {
  const commands: RunCommand[] = []
  const scripts = new Set(input.packageScripts)

  if (scripts.has('dev')) {
    commands.push({
      id: 'npm-dev',
      label: 'npm run dev',
      command: 'npm run dev',
      description: 'Start the development script from package.json'
    })
  }
  if (scripts.has('start')) {
    commands.push({
      id: 'npm-start',
      label: 'npm start',
      command: 'npm start',
      description: 'Run the start script from package.json'
    })
  }
  if (scripts.has('test')) {
    commands.push({
      id: 'npm-test',
      label: 'npm test',
      command: 'npm test',
      description: 'Run the test script from package.json'
    })
  }
  if (input.mainPy) {
    const command = input.isWindows ? 'python main.py' : 'python3 main.py'
    commands.push({
      id: 'python-main',
      label: command,
      command,
      description: 'Run main.py in the open folder'
    })
  }
  return commands.slice(0, MAX_RUN_COMMANDS)
}

// CSI, OSC, and two-character escape sequences. Terminals and tools emit these
// for colors and cursor moves; the simple output view shows plain text.
const ANSI_PATTERN =
  // eslint-disable-next-line no-control-regex
  /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007]*(?:\u0007|\u001b\\)|\u001b[@-Z\\-_]/g

/** Removes terminal color and cursor escape sequences from command output. */
export function stripAnsi(text: string): string {
  return text.replace(ANSI_PATTERN, '')
}

/** Normalizes line breaks from shell output and drops carriage-return overwrites. */
export function cleanTerminalText(text: string): string {
  return stripAnsi(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}
