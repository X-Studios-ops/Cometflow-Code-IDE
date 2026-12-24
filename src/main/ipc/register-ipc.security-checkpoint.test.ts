import { describe, expect, it, vi } from 'vitest'

const { handlers, electron } = vi.hoisted(() => {
  const handlers = new Map<string, (...args: unknown[]) => unknown>()
  const electron = {
    ipcMain: {
      handle: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => {
        handlers.set(channel, handler)
      })
    },
    app: { getVersion: () => '0.0.0', getPath: () => '/tmp' },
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

const TRUSTED_ROOT = '/trusted/project'

function createIpc(rootPath: string | null) {
  handlers.clear()
  const securityService = {
    scanWorkspace: vi.fn(() => []),
    audit: vi.fn(() => ({ command: 'npm audit', output: '' })),
    licenses: vi.fn(() => [])
  }
  const checkpointService = {
    list: vi.fn(() => []),
    create: vi.fn(() => ({ id: 'cp', timestamp: 1, label: '', files: [], sizeBytes: 0 })),
    restore: vi.fn(() => []),
    read: vi.fn(() => '')
  }
  const options: Record<string, unknown> = {
    projectFiles: { rootPath },
    securityService,
    checkpointService,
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
    previewService: {},
    sqliteService: {},
    githubApiService: {},
    hardwareService: {},
    toolsService: {},
    apiClientService: {}
  }
  registerIpc(options as never)
  const event = { sender: { id: 1, isDestroyed: () => false, send: vi.fn() } }
  return { securityService, checkpointService, event }
}

describe('security and checkpoint IPC trusted workspace', () => {
  it('refuses security scan when no folder is open', async () => {
    const { securityService, event } = createIpc(null)
    const scan = handlers.get(IPC.securityScan)!
    await expect(scan(event)).rejects.toThrow(/open a folder/i)
    expect(securityService.scanWorkspace).not.toHaveBeenCalled()
  })

  it('uses the trusted root for security scan and ignores a renderer-supplied path', async () => {
    const { securityService, event } = createIpc(TRUSTED_ROOT)
    const scan = handlers.get(IPC.securityScan)!
    await scan(event, '/etc')
    expect(securityService.scanWorkspace).toHaveBeenCalledWith(TRUSTED_ROOT)
  })

  it('refuses checkpoint list when no folder is open', async () => {
    const { checkpointService, event } = createIpc(null)
    const list = handlers.get(IPC.checkpointList)!
    await expect(list(event)).rejects.toThrow(/open a folder/i)
    expect(checkpointService.list).not.toHaveBeenCalled()
  })

  it('uses the trusted root for checkpoints and ignores a renderer-supplied path', async () => {
    const { checkpointService, event } = createIpc(TRUSTED_ROOT)
    const create = handlers.get(IPC.checkpointCreate)!
    await create(event, '/etc', 'label', ['a.ts'])
    expect(checkpointService.create).toHaveBeenCalledWith(TRUSTED_ROOT, 'label', ['a.ts'])
  })
})
