import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { runChildProcess } from '../util/timeout'

const FORMAT_TIMEOUT_MS = 30_000

export class FormatService {
  async format(language: string, filePath: string, content: string): Promise<string> {
    if (language === 'typescript' || language === 'javascript' || language === 'json' || language === 'css' || language === 'markdown' || language === 'html') {
      return this.run(this.resolvePrettier(), ['--stdin-filepath', filePath], content)
    }
    if (language === 'python') {
      // Try black first, then yapf.
      try {
        return await this.run('black', ['--quiet', '-'], content)
      } catch {
        return this.run('yapf', [], content)
      }
    }
    throw new Error('No formatter is available for this file type.')
  }

  private resolvePrettier(): string {
    const candidates = [
      join(process.cwd(), 'node_modules', '.bin', 'prettier'),
      resolve(process.resourcesPath ?? '', 'app.asar.unpacked', 'node_modules', '.bin', 'prettier'),
      resolve(process.resourcesPath ?? '', 'app', 'node_modules', '.bin', 'prettier')
    ]
    for (const candidate of candidates) {
      if (candidate && existsSync(candidate)) return candidate
    }
    return 'prettier'
  }

  private async run(command: string, args: string[], input: string): Promise<string> {
    const result = await runChildProcess(command, args, { input }, FORMAT_TIMEOUT_MS)
    if (result.timedOut) {
      throw new Error(`${command} timed out after ${FORMAT_TIMEOUT_MS} ms.`)
    }
    if (result.error) {
      throw new Error(`${command} is not available: ${result.error.message}`)
    }
    if (result.code !== 0) {
      throw new Error(result.stderr.trim() || `${command} failed with exit code ${result.code}.`)
    }
    return result.stdout
  }
}
