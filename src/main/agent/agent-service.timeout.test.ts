import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDefaultSettings } from '@shared/settings'
import type { ProjectFiles } from '../files/file-service'
import type { ModelManager } from '../model-manager/model-manager'
import type { SettingsStore } from '../settings/settings-store'
import { AgentService } from './agent-service'

vi.mock('../util/timeout', () => ({
  runChildProcess: vi.fn(async () => ({ stdout: '', stderr: '', code: null, signal: null, timedOut: true, error: null }))
}))

interface FakeFiles { files: Map<string, string>; projectFiles: ProjectFiles }
function createFakeFiles(initial: Record<string, string>): FakeFiles {
  const files = new Map(Object.entries(initial))
  const projectFiles = {
    async readFile(path: string) { const c = files.get(path); if (c === undefined) throw new Error('no'); return { path, content: c, sizeBytes: c.length } },
    async applyWrite(path: string, content: string) { files.set(path, content) },
    async remove(path: string) { files.delete(path) },
    async searchFiles() { return { files: [...files.keys()] } },
    async list() { return [] }
  } as unknown as ProjectFiles
  return { files, projectFiles }
}

let backupDir: string
beforeEach(async () => { backupDir = await mkdtemp(join(tmpdir(), 'cometflow-agent-timeout-')) })
afterEach(async () => { await rm(backupDir, { recursive: true, force: true }) })

describe('AgentService verification timeout', () => {
  it('surfaces a timeout when verification hangs', async () => {
    const fake = createFakeFiles({ 'a.txt': 'old\\n' })
    const defaults = createDefaultSettings()
    const settings = {
      ...defaults,
      selectedModel: 'test-model',
      agentVerificationCommand: 'npm test',
      // The permission gate is covered in agent-service.test.ts; this test targets the timeout path.
      permissionPolicies: { ...defaults.permissionPolicies, 'file-edit': 'allow' as const, 'terminal-command': 'allow' as const }
    }
    const settingsStore = { get: async () => settings } as unknown as SettingsStore
    const modelManager = { prepareChat: async () => ({ provider: { id: 't', label: 'T', baseUrl: '', streamChat: async () => undefined }, settings }) } as unknown as ModelManager
    const service = new AgentService({ getRoot: () => '/workspace', projectFiles: fake.projectFiles, modelManager, settingsStore, backupDir })
    await expect(service.apply({ summary: 's', operations: [{ path: 'a.txt', action: 'update', content: 'new\\n' }] }, ['a.txt'], () => undefined, 'req')).rejects.toThrow(/timed out/i)
  })
})
