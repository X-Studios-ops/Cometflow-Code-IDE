import type { WorkspaceState } from '@shared/contracts'
import { createEmptyWorkspace, sanitizeWorkspace } from '@shared/workspace'
import type { JsonFile } from '../storage/json-file'

/** Reads and writes workspace.json: the local list of chat threads. */
export class WorkspaceStore {
  constructor(private readonly file: JsonFile) {}

  async load(): Promise<WorkspaceState> {
    const stored = await this.file.read()
    if (stored === undefined) return createEmptyWorkspace()
    return sanitizeWorkspace(stored)
  }

  async save(input: unknown): Promise<void> {
    await this.file.write(sanitizeWorkspace(input))
  }
}
