import { appendFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'

/** Writes readable lines to cometflow.log in the app data folder. */
export class AppLogger {
  private readonly filePath: string

  constructor(dataDir: string) {
    this.filePath = join(dataDir, 'cometflow.log')
  }

  get path(): string {
    return this.filePath
  }

  async write(level: string, message: string): Promise<void> {
    try {
      await mkdir(dirname(this.filePath), { recursive: true })
      const line = `${new Date().toISOString()} [${level}] ${message.replace(/\r?\n/g, ' ')}\n`
      await appendFile(this.filePath, line, 'utf8')
    } catch {
      // Logging must never break the app.
    }
  }

  info(message: string): void {
    void this.write('info', message)
  }

  warn(message: string): void {
    void this.write('warn', message)
  }

  error(message: string): void {
    void this.write('error', message)
  }
}
