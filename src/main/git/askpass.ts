import { chmod, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const TOKEN_ENV = 'COMETFLOW_GIT_TOKEN'
const TOKEN_USERNAME = 'x-access-token'

/**
 * The askpass script git runs instead of asking the user. It prints the
 * GitHub token from the environment for password prompts, and a fixed
 * placeholder for username prompts. The token never appears in arguments.
 */
export function askpassScript(platform: NodeJS.Platform): string {
  if (platform === 'win32') {
    return [
      '@echo off',
      'setlocal EnableDelayedExpansion',
      'set "prompt=%~1"',
      'echo !prompt!| findstr /I "Username" >nul',
      'if !errorlevel! equ 0 (',
      `  echo ${TOKEN_USERNAME}`,
      ') else (',
      `  echo(!${TOKEN_ENV}!`,
      ')',
      ''
    ].join('\r\n')
  }

  return [
    '#!/bin/sh',
    'case "$1" in',
    `  *[Uu]sername*) printf '%s\\n' '${TOKEN_USERNAME}' ;;`,
    `  *) printf '%s\\n' "$${TOKEN_ENV}" ;;`,
    'esac',
    ''
  ].join('\n')
}

/** Writes the askpass script for the current platform and builds the git environment. */
export class AskpassHelper {
  private scriptPath: Promise<string> | null = null

  constructor(
    private readonly directory: string,
    private readonly platform: NodeJS.Platform = process.platform
  ) {}

  path(): Promise<string> {
    if (!this.scriptPath) this.scriptPath = this.writeScript()
    return this.scriptPath
  }

  private async writeScript(): Promise<string> {
    await mkdir(this.directory, { recursive: true })
    const fileName = this.platform === 'win32' ? 'cometflow-git-askpass.cmd' : 'cometflow-git-askpass.sh'
    const file = join(this.directory, fileName)
    await writeFile(file, askpassScript(this.platform), 'utf8')
    if (this.platform !== 'win32') await chmod(file, 0o700)
    return file
  }

  /** Environment for git network commands. The token is passed only here. */
  async env(token: string | null): Promise<NodeJS.ProcessEnv> {
    const script = await this.path()
    return {
      ...process.env,
      LC_ALL: 'C',
      LANG: 'C',
      GIT_TERMINAL_PROMPT: '0',
      GIT_ASKPASS: script,
      SSH_ASKPASS: script,
      GIT_ASKPASS_REQUIRE: 'force',
      [TOKEN_ENV]: token ?? ''
    }
  }
}
