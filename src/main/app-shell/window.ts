import { app, BrowserWindow, clipboard, Menu, type MenuItemConstructorOptions } from 'electron'
import { join } from 'node:path'
import { isSafeExternalUrl, openExternalSafe } from './external-links'

/**
 * Windows uses the ICO file for the taskbar and Alt-Tab. Packaged builds read
 * it from extraResources; development reads it from the repository.
 */
function resolveWindowIcon(): string | undefined {
  if (process.platform !== 'win32') return undefined
  return app.isPackaged
    ? join(process.resourcesPath, 'icon.ico')
    : join(app.getAppPath(), 'build', 'icon.ico')
}

function isDevServerUrl(url: string, devServerUrl: string | undefined): boolean {
  if (!devServerUrl) return false
  try {
    return new URL(url).origin === new URL(devServerUrl).origin
  } catch {
    return false
  }
}

/** Sends links to the default browser and blocks in-app navigation. */
function wireNavigation(window: BrowserWindow): void {
  const { webContents } = window
  const devServerUrl = process.env['ELECTRON_RENDERER_URL']

  const openExternally = (url: string): void => {
    if (!isSafeExternalUrl(url)) return
    void openExternalSafe(url).catch((error: unknown) => {
      console.warn(`[app-shell] Could not open ${url}:`, error)
    })
  }

  webContents.setWindowOpenHandler(({ url }) => {
    openExternally(url)
    return { action: 'deny' }
  })

  webContents.on('will-navigate', (event, url) => {
    if (url === webContents.getURL() || isDevServerUrl(url, devServerUrl)) return

    event.preventDefault()
    openExternally(url)
  })
}

/** Adds a native right-click menu for text fields, selected text, and links. */
function wireContextMenu(window: BrowserWindow): void {
  window.webContents.on('context-menu', (_event, params) => {
    const template: MenuItemConstructorOptions[] = []
    const hasSelection = params.selectionText.trim().length > 0

    if (params.isEditable) {
      template.push(
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { type: 'separator' },
        { role: 'selectAll' }
      )
    } else if (hasSelection) {
      template.push({ role: 'copy' })
    }

    if (params.linkURL && isSafeExternalUrl(params.linkURL)) {
      if (template.length > 0) template.push({ type: 'separator' })
      template.push(
        {
          label: 'Open link in browser',
          click: () => {
            void openExternalSafe(params.linkURL).catch((error: unknown) => {
              console.warn(`[app-shell] Could not open ${params.linkURL}:`, error)
            })
          }
        },
        {
          label: 'Copy link address',
          click: () => clipboard.writeText(params.linkURL)
        }
      )
    }

    if (!app.isPackaged) {
      if (template.length > 0) template.push({ type: 'separator' })
      template.push({ role: 'toggleDevTools' })
    }

    if (template.length === 0) return
    Menu.buildFromTemplate(template).popup({ window })
  })
}

/** Creates the main Cometflow IDE window. */
export function createMainWindow(): BrowserWindow {
  const isWindows = process.platform === 'win32'
  const windowIcon = resolveWindowIcon()

  const window = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 1024,
    minHeight: 660,
    show: false,
    backgroundColor: '#F3F5F7',
    title: 'Cometflow IDE',
    ...(windowIcon ? { icon: windowIcon } : {}),
    ...(isWindows
      ? {
          titleBarStyle: 'hidden' as const,
          titleBarOverlay: {
            color: '#F3F5F7',
            symbolColor: '#17212B',
            height: 38
          }
        }
      : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      spellcheck: true
    }
  })

  // Show the window as early as possible. On slower laptops the first paint
  // can take several seconds; the user should still see the window open.
  let shown = false
  const showWindow = (): void => {
    if (shown || window.isDestroyed()) return
    shown = true
    window.show()
  }
  window.once('ready-to-show', showWindow)
  window.once('closed', () => clearTimeout(showFallback))
  const showFallback = setTimeout(showWindow, 1500)

  window.webContents.on('did-finish-load', showWindow)
  window.webContents.on('did-fail-load', (_event, code, description, url) => {
    console.error(`[app-shell] Failed to load ${url} (${code}): ${description}`)
    showWindow()
  })
  window.webContents.on('render-process-gone', (_event, details) => {
    console.error(`[app-shell] Renderer stopped: ${details.reason}`)
    showWindow()
  })

  const devServerUrl = process.env['ELECTRON_RENDERER_URL']
  if (devServerUrl) {
    void window.loadURL(devServerUrl)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  wireNavigation(window)
  wireContextMenu(window)

  return window
}
