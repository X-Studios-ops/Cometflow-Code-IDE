import { app, BrowserWindow, Menu } from 'electron'
import { IPC } from '@shared/contracts'
import { API_ALLOWED_HOSTS, normalizeAllowedHosts } from '@shared/api-client'
import { join, resolve } from 'node:path'
import { resolveGithubClientId } from '@shared/github-client'
import { createMainWindow } from './app-shell/window'
import { ProjectFiles } from './files/file-service'
import { GitService } from './git/git-service'
import { GitHubAuthService } from './github/github-auth'
import { GitHubApiService } from './github/github-api'
import { electronSafeStorageCipher } from './github/safe-storage-cipher'
import { GitHubTokenStore } from './github/token-store'
import { registerIpc } from './ipc/register-ipc'
import { registerMcpPermissionIpc } from './ipc/mcp-permission-ipc'
import { AgentService } from './agent/agent-service'
import { FormatService } from './format/format-service'
import { EslintService } from './lint/eslint-service'
import { LspManager } from './lsp/lsp-manager'
import { ModelManager } from './model-manager/model-manager'
import { ApiKeyStore } from './ai-keys/api-key-store'
import { DeployTokenStore } from './deploy/deploy-token-store'
import { DeployService } from './deploy/deploy-service'
import { PackageService } from './packages/package-service'
import { PreviewService } from './preview/preview-service'
import { SqliteService } from './data/sqlite-service'
import { HardwareService } from './hardware/hardware-service'
import { ToolsService } from './tools/tools-service'
import { SecurityService } from './security/security-service'
import { CheckpointService } from './time-machine/checkpoint-service'
import { ApiClientService } from './network/api-client-service'
import { SearchService } from './search/search-service'
import { CodebaseIndexService } from './codebase/codebase-service'
import { DebugService } from './debug/debug-service'
import { NodeDebugAdapter, PythonDebugAdapter } from './debug/debug-adapters'
import { TestService } from './testing/test-service'
import { EditorSessionStore } from './session/editor-session-store'
import { SettingsStore } from './settings/settings-store'
import { JsonFile } from './storage/json-file'
import { AppLogger } from './logging/logger'
import { TerminalService } from './terminal/terminal-service'
import { McpManager } from './mcp/mcp-client'
import { WorkspaceStore } from './workspace/workspace-store'
import { ExtensionManager } from './extensions/extension-manager'

const APP_NAME = 'Cometflow IDE'
const APP_ID = 'com.xstudiosops.cometflow'

app.setName(APP_NAME)
app.setAppUserModelId(APP_ID)

// Settings and chats live here on this computer. COMETFLOW_USER_DATA lets
// developers and tests use an isolated folder without touching real data.
const dataDir = process.env.COMETFLOW_USER_DATA
  ? resolve(process.env.COMETFLOW_USER_DATA)
  : join(app.getPath('appData'), APP_NAME)
app.setPath('userData', dataDir)

const settingsStore = new SettingsStore(new JsonFile(join(dataDir, 'settings.json')))
const workspaceStore = new WorkspaceStore(new JsonFile(join(dataDir, 'workspace.json')))
const editorSessionStore = new EditorSessionStore(new JsonFile(join(dataDir, 'editor-session.json')))
const projectFiles = new ProjectFiles()
const extensionManager = new ExtensionManager({
  pluginsDir: join(dataDir, 'plugins'),
  stateFile: join(dataDir, 'extensions.json'),
  storageDir: join(dataDir, 'extension-storage'),
  getWorkspacePath: () => projectFiles.rootPath,
  notify: (message) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) window.webContents.send('extensions:message', message)
    }
  }
})
const apiKeyStore = new ApiKeyStore(new JsonFile(join(dataDir, 'api-keys.json')), electronSafeStorageCipher)
const deployTokenStore = new DeployTokenStore(new JsonFile(join(dataDir, 'deploy-tokens.json')), electronSafeStorageCipher)
const deployService = new DeployService({ tokenStore: deployTokenStore, fetchImpl: fetch })
const modelManager = new ModelManager(settingsStore, apiKeyStore)
const formatService = new FormatService()
const eslintService = new EslintService()
const lspManager = new LspManager({
  onStatus: (event) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) window.webContents.send(IPC.lspStatus, event)
    }
  },
  onDiagnostics: (event) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) window.webContents.send(IPC.lspDiagnostics, event)
    }
  }
})
const mcpManager = new McpManager({
  getRoot: () => projectFiles.rootPath,
  projectFiles
})
const agentService = new AgentService({
  getRoot: () => projectFiles.rootPath,
  projectFiles,
  modelManager,
  settingsStore,
  backupDir: join(dataDir, 'agent-backups'),
  mcpManager
})

// GitHub sign-in: the token is stored encrypted with Electron safeStorage.
const githubTokenStore = new GitHubTokenStore(
  new JsonFile(join(dataDir, 'github-auth.json')),
  electronSafeStorageCipher
)
const githubAuth = new GitHubAuthService({
  tokenStore: githubTokenStore,
  getClientConfig: async () => {
    const settings = await settingsStore.get()
    return resolveGithubClientId({
      env: process.env.COMETFLOW_GITHUB_CLIENT_ID,
      settings: settings.githubClientId
    })
  }
})
const gitService = new GitService({
  getToken: () => githubAuth.getToken(),
  askpassDir: join(dataDir, 'git'),
  getSettings: () => settingsStore.get()
})
const searchService = new SearchService({ getRoot: () => projectFiles.rootPath })
const codebaseIndexService = new CodebaseIndexService(dataDir)
const terminalService = new TerminalService({ getRoot: () => projectFiles.rootPath, getSettings: () => settingsStore.get() })
const debugService = new DebugService({
  getRoot: () => projectFiles.rootPath,
  createAdapter: (language) => (language === 'python' ? new PythonDebugAdapter() : new NodeDebugAdapter())
})
const testService = new TestService({ getRoot: () => projectFiles.rootPath })
const packageService = new PackageService({ getRoot: () => projectFiles.rootPath })
const previewService = new PreviewService()
const sqliteService = new SqliteService()
const hardwareService = new HardwareService()
const toolsService = new ToolsService()
const securityService = new SecurityService()
const checkpointService = new CheckpointService()
const apiClientService = new ApiClientService({
  allowedHosts: normalizeAllowedHosts([
    ...API_ALLOWED_HOSTS,
    ...(process.env['COMETFLOW_API_ALLOWED_HOSTS'] ?? '').split(',')
  ])
})
const githubApiService = new GitHubApiService({ getToken: () => githubAuth.getToken() })
const logger = new AppLogger(dataDir)

let mainWindow: BrowserWindow | null = null
let disposeIpc: (() => void) | null = null
let disposeMcpIpc: (() => void) | null = null

function openMainWindow(): void {
  mainWindow = createMainWindow()
  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

const hasSingleInstanceLock = app.requestSingleInstanceLock()

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })

  app
    .whenReady()
    .then(() => {
      if (process.platform !== 'darwin') {
        Menu.setApplicationMenu(null)
      }

      disposeIpc = registerIpc({
        settingsStore,
        workspaceStore,
        modelManager,
        projectFiles,
        editorSessionStore,
        gitService,
        githubAuth,
        searchService,
        terminalService,
        packageService,
        apiKeyStore,
        deployTokenStore,
        deployService,
        agentService,
        codebaseIndexService,
        formatService,
        eslintService,
        lspManager,
        debugService,
        testService,
        logger,
        extensionManager,
        previewService,
        sqliteService,
        githubApiService,
        hardwareService,
        toolsService,
        securityService,
        checkpointService,
        apiClientService
      })
      disposeMcpIpc = registerMcpPermissionIpc({ agentService, mcpManager })
      openMainWindow()
      void extensionManager.load().catch((error: unknown) => {
        console.error('[cometflow] Failed to load extensions:', error)
      })

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) openMainWindow()
      })
    })
    .catch((error: unknown) => {
      console.error('[cometflow] Failed to start:', error)
      app.quit()
    })

  app.on('before-quit', () => {
    disposeMcpIpc?.()
    disposeMcpIpc = null
    disposeIpc?.()
    disposeIpc = null
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
