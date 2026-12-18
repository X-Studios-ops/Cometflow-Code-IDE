import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/**
 * A small JSON file store. Writes are queued and atomic (write to a temp file,
 * then rename), so two rapid saves can never leave a half-written file.
 */
export class JsonFile {
  private queue: Promise<void> = Promise.resolve()

  constructor(readonly filePath: string) {}

  /** Reads the JSON value, or returns undefined when the file is missing or unreadable. */
  async read(): Promise<unknown> {
    try {
      const raw = await readFile(this.filePath, 'utf8')
      return JSON.parse(raw) as unknown
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code !== 'ENOENT') {
        console.warn(`[storage] Could not read ${this.filePath}:`, error)
      }
      return undefined
    }
  }

  /** Queues a full-file write. The returned promise settles when this write is on disk. */
  write(value: unknown): Promise<void> {
    const operation = this.queue.then(() => this.writeNow(value))
    // Keep the queue alive after a failed write so later saves can still succeed.
    this.queue = operation.catch(() => undefined)
    return operation
  }

  private async writeNow(value: unknown): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true })
    const tempPath = `${this.filePath}.${process.pid}.tmp`
    await writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
    await rename(tempPath, this.filePath)
  }
}
