import { spawn } from 'node:child_process'

export class FormatService {
  async format(language: string, filePath: string, content: string): Promise<string> {
    if (language === 'typescript' || language === 'javascript' || language === 'json' || language === 'css' || language === 'markdown' || language === 'html') {
      return this.run('prettier', ['--stdin-filepath', filePath], content)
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

  private run(command: string, args: string[], input: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] })
      let stdout = ''
      let stderr = ''
      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8')
      })
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8')
      })
      child.on('error', (error) => {
        reject(new Error(`${command} is not available: ${error.message}`))
      })
      child.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(stderr.trim() || `${command} failed with exit code ${code}.`))
          return
        }
        resolve(stdout)
      })
      child.stdin.write(input)
      child.stdin.end()
    })
  }
}
