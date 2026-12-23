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

function createPreviewIpc(): {
  previewService: { start: ReturnType<typeof vi.fn>; saveScreenshot: ReturnType<typeof vi.fn> }
  event: { sender: { id: number; isDestroyed: () => boolean; send: ReturnType<typeof vi.fn> } }
} {
  handlers.clear()
  const previewService = {
    start: vi.fn(async () => undefined),
    saveScreenshot: vi.fn(async () => `${TRUSTED_ROOT}/screenshots/screenshot-1.png`)
  }
  const options: Record<string, unknown> = {
    projectFiles: { rootPath: TRUSTED_ROOT },
    previewService,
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
  const event = {
    sender: {
      id: 1,
      isDestroyed: () => false,
      send: vi.fn()
    }
  }
  return { previewService, event }
}

describe('preview IPC trusted workspace', () => {
  it('refuses a renderer-supplied folder outside the open folder', async () => {
    const { previewService, event } = createPreviewIpc()
    const start = handlers.get(IPC.previewStart)!

    await expect(start(event, 'npm run dev', '/outside/project')).rejects.toThrow(
      /must match the open folder/i
    )
    expect(previewService.start).not.toHaveBeenCalled()
  })

  it('uses the trusted project root when no folder is supplied', async () => {
    const { previewService, event } = createPreviewIpc()
    const start = handlers.get(IPC.previewStart)!

    await start(event, 'npm run dev', undefined)

    expect(previewService.start).toHaveBeenCalledWith('npm run dev', TRUSTED_ROOT, expect.any(Function))
  })

  it('refuses a different folder for screenshots and uses the trusted root otherwise', async () => {
    const { previewService, event } = createPreviewIpc()
    const screenshot = handlers.get(IPC.previewScreenshot)!

    await expect(screenshot(event, 'cG5n', '/outside/project')).rejects.toThrow(
      /must match the open folder/i
    )
    expect(previewService.saveScreenshot).not.toHaveBeenCalled()

    await screenshot(event, 'cG5n', undefined)
    expect(previewService.saveScreenshot).toHaveBeenCalledWith('cG5n', TRUSTED_ROOT)
  })

  it('keeps the normal flow when the renderer sends the trusted root itself', async () => {
    const { previewService, event } = createPreviewIpc()
    const start = handlers.get(IPC.previewStart)!

    await start(event, 'npm run dev', TRUSTED_ROOT)

    expect(previewService.start).toHaveBeenCalledWith('npm run dev', TRUSTED_ROOT, expect.any(Function))
  })
})
