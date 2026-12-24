import { describe, expect, it, vi } from 'vitest'

const { handlers, electron } = vi.hoisted(() => {
  const handlers = new Map<string, (...args: unknown[]) => unknown>()
  const electron = {
    ipcMain: { handle: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => handlers.set(channel, handler)) },
    app: { getVersion: () => '2.1.2', getPath: () => '/tmp' },
    shell: { openPath: vi.fn(), openExternal: vi.fn() },
    clipboard: { writeText: vi.fn() },
    dialog: { showOpenDialog: vi.fn() },
    BrowserWindow: { fromWebContents: vi.fn() }
  }
  return { handlers, electron }
})

vi.mock('electron', () => electron)

import { IPC } from '@shared/contracts'
import { registerIpc } from './register-ipc'

describe('app check for updates timeout', () => {
  it('does not hang when the release endpoint never responds', async () => {
    handlers.clear()
    vi.stubGlobal('fetch', vi.fn((_url: unknown, init?: { signal?: AbortSignal }) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    })))
    const options = {
      projectFiles: { rootPath: null },
      previewService: {},
      logger: { path: '/tmp/log', error: vi.fn() },
      apiKeyStore: {},
      modelManager: {},
      settingsStore: {},
      workspaceStore: {},
      editorSessionStore: {},
      gitService: {},
      githubAuth: {},
      searchService: {},
      terminalService: {},
      packageService: {},
      deployTokenStore: {},
      deployService: {},
      agentService: {},
      codebaseIndexService: {},
      debugService: {},
      testService: {},
      formatService: {},
      eslintService: {},
      lspManager: {},
      extensionManager: {},
      sqliteService: {},
      githubApiService: {},
      hardwareService: {},
      toolsService: {},
      securityService: {},
      checkpointService: {},
      apiClientService: {}
    }
    registerIpc(options as never)
    const handler = handlers.get(IPC.appCheckForUpdates)!
    const result = (await handler()) as { message: string; hasUpdate: boolean }
    expect(result.hasUpdate).toBe(false)
    expect(result.message).toMatch(/timed out/i)
    vi.unstubAllGlobals()
  }, 10_000)
})
