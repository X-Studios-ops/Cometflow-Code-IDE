import { appendFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const SECRET_PATTERNS: [RegExp, string][] = [
  // GitHub personal, OAuth, user, server, refresh tokens and fine-grained tokens.
  [/\b(?:gh[oprsu]_[A-Za-z0-9_]{10,}|github_pat_[A-Za-z0-9_]{10,})\b/g, '[redacted-token]'],
  // Bearer tokens in headers or copied error text.
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [redacted]'],
  // Common API key shapes (OpenAI, Google Gemini).
  [/\bsk-[A-Za-z0-9_-]{16,}\b/g, '[redacted-key]'],
  [/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[redacted-key]'],
  // Passwords or tokens inside a URL, for example https://user:token@github.com.
  [/([a-z][a-z0-9+.-]*:\/\/)[^/\s:@]+:[^/\s@]+@/gi, '$1[redacted]@']
]

/** Removes tokens, keys, and URL passwords from text before it is logged or shown. */
export function redactSecrets(message: string): string {
  let result = message
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    result = result.replace(pattern, replacement)
  }
  return result
}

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
      const line = `${new Date().toISOString()} [${level}] ${redactSecrets(message).replace(/\r?\n/g, ' ')}\n`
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
