import type { EditorSession } from '@shared/contracts'
import { createEmptyEditorSession, sanitizeEditorSession } from '@shared/editor'
import type { JsonFile } from '../storage/json-file'

/** Reads and writes editor-session.json: the last folder and open tabs. */
export class EditorSessionStore {
  constructor(private readonly file: JsonFile) {}

  async load(): Promise<EditorSession> {
    const stored = await this.file.read()
    if (stored === undefined) return createEmptyEditorSession()
    return sanitizeEditorSession(stored)
  }

  async save(input: unknown): Promise<void> {
    await this.file.write(sanitizeEditorSession(input))
  }
}
