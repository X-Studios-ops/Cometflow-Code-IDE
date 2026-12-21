import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as vm from 'node:vm'
import { validateExtensionManifest, type ExtensionManifest, type ExtensionRecord } from '@shared/extensions'

interface ExtensionState {
  enabled: Record<string, boolean>
}

export interface ExtensionCommand {
  extensionId: string
  id: string
  title: string
  keybinding?: string
}

interface ManagerOptions {
  pluginsDir: string
  stateFile: string
  storageDir: string
  getWorkspacePath: () => string | null
  notify: (message: string) => void
}

export class ExtensionManager {
  private pluginsDir: string
  private stateFile: string
  private storageDir: string
  private getWorkspacePath: () => string | null
  private notify: (message: string) => void
  private records: ExtensionRecord[] = []
  private handlers = new Map<string, (args?: unknown) => Promise<void> | void>()
  private settingsTabs: unknown[] = []

  constructor(options: ManagerOptions) {
    this.pluginsDir = options.pluginsDir
    this.stateFile = options.stateFile
    this.storageDir = options.storageDir
    this.getWorkspacePath = options.getWorkspacePath
    this.notify = options.notify
  }

  private readState(): ExtensionState {
    try {
      const raw = JSON.parse(readFileSync(this.stateFile, 'utf8'))
      if (raw && typeof raw === 'object' && raw.enabled && typeof raw.enabled === 'object') {
        return { enabled: raw.enabled as Record<string, boolean> }
      }
    } catch {
      // ignore missing or corrupt state
    }
    return { enabled: {} }
  }

  private writeState(state: ExtensionState): void {
    mkdirSync(this.storageDir, { recursive: true })
    writeFileSync(this.stateFile, JSON.stringify(state, null, 2), 'utf8')
  }

  scan(): ExtensionRecord[] {
    const state = this.readState()
    if (!existsSync(this.pluginsDir)) return []
    const entries = readdirSync(this.pluginsDir, { withFileTypes: true })
    const records: ExtensionRecord[] = []
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const folderPath = join(this.pluginsDir, entry.name)
      const manifestPath = join(folderPath, 'manifest.json')
      let record: ExtensionRecord
      try {
        const rawManifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
        const validation = validateExtensionManifest(rawManifest)
        if (!validation.ok) {
          record = {
            id: entry.name,
            name: entry.name,
            version: '0.0.0',
            description: '',
            main: 'index.js',
            folderPath,
            enabled: false,
            error: validation.error,
            commands: []
          }
        } else {
          const manifest: ExtensionManifest = validation.manifest
          const enabled = state.enabled[manifest.id] !== false
          record = {
            id: manifest.id,
            name: manifest.name,
            version: manifest.version,
            description: manifest.description,
            main: manifest.main,
            folderPath,
            enabled,
            error: null,
            commands: manifest.contributes?.commands ?? []
          }
        }
      } catch (error) {
        record = {
          id: entry.name,
          name: entry.name,
          version: '0.0.0',
          description: '',
          main: 'index.js',
          folderPath,
          enabled: false,
          error: error instanceof Error ? error.message : 'Failed to read manifest.',
          commands: []
        }
      }
      records.push(record)
    }
    return records
  }

  private storagePath(pluginId: string): string {
    return join(this.storageDir, `${pluginId}.json`)
  }

  private readPluginStorage(pluginId: string): Record<string, unknown> {
    try {
      const raw = JSON.parse(readFileSync(this.storagePath(pluginId), 'utf8'))
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>
    } catch {
      // ignore
    }
    return {}
  }

  private writePluginStorage(pluginId: string, data: Record<string, unknown>): void {
    mkdirSync(this.storageDir, { recursive: true })
    writeFileSync(this.storagePath(pluginId), JSON.stringify(data, null, 2), 'utf8')
  }

  private activate(record: ExtensionRecord): void {
    const entryPath = join(record.folderPath, record.main)
    const code = readFileSync(entryPath, 'utf8')
    const module = { exports: {} as { activate?: (api: unknown) => void | Promise<void> } }
    const context: Record<string, unknown> = {
      module,
      exports: module.exports,
      console: {
        log: (...args: unknown[]) => console.log(...args),
        warn: (...args: unknown[]) => console.warn(...args),
        error: (...args: unknown[]) => console.error(...args)
      }
    }
    const script = new vm.Script(code, { filename: entryPath })
    script.runInNewContext(context, { timeout: 5000 })

    const exported =
      module.exports && typeof module.exports === 'object' ? module.exports : (context.exports as Record<string, unknown>)

    const api = {
      registerCommand: (id: string, handler: (args?: unknown) => void | Promise<void>) => {
        this.handlers.set(`ext:${record.id}:${id}`, handler)
      },
      showMessage: (message: string) => {
        this.notify(String(message))
      },
      getActiveWorkspacePath: () => this.getWorkspacePath(),
      storage: {
        read: async (key: string) => {
          const data = this.readPluginStorage(record.id)
          return data[key]
        },
        write: async (key: string, value: unknown) => {
          const data = this.readPluginStorage(record.id)
          data[key] = value
          this.writePluginStorage(record.id, data)
        }
      },
      registerSettingsTab: (tab: unknown) => {
        this.settingsTabs.push(tab)
      },
      notifications: Object.freeze([])
    }

    if (typeof exported.activate === 'function') {
      const result = exported.activate(api)
      if (result && typeof (result as Promise<void>).then === 'function') {
        // fire and forget; errors handled by caller
        void (result as Promise<void>).catch((error: unknown) => {
          record.error = error instanceof Error ? error.message : String(error)
        })
      }
    }
  }

  async load(): Promise<ExtensionRecord[]> {
    this.records = this.scan()
    this.handlers.clear()
    for (const record of this.records) {
      if (!record.enabled || record.error) continue
      try {
        this.activate(record)
      } catch (error) {
        record.error = error instanceof Error ? error.message : String(error)
      }
    }
    return this.records
  }

  async reload(): Promise<ExtensionRecord[]> {
    this.handlers.clear()
    return this.load()
  }

  async setEnabled(id: string, enabled: boolean): Promise<ExtensionRecord | null> {
    const record = this.records.find((item) => item.id === id)
    if (!record) return null
    record.enabled = enabled
    const state = this.readState()
    state.enabled[id] = enabled
    this.writeState(state)
    if (enabled) {
      record.error = null
      try {
        this.activate(record)
      } catch (error) {
        record.error = error instanceof Error ? error.message : String(error)
      }
    } else {
      for (const key of [...this.handlers.keys()]) {
        if (key.startsWith(`ext:${id}:`)) this.handlers.delete(key)
      }
    }
    return record
  }

  getPluginsDir(): string {
    return this.pluginsDir
  }

  getRecords(): ExtensionRecord[] {
    return this.records
  }

  getCommands(): ExtensionCommand[] {
    const commands: ExtensionCommand[] = []
    for (const record of this.records) {
      if (!record.enabled || record.error) continue
      for (const command of record.commands) {
        commands.push({
          extensionId: record.id,
          id: command.id,
          title: command.title,
          keybinding: command.keybinding
        })
      }
    }
    return commands
  }

  async runCommand(commandId: string): Promise<void> {
    const handler = this.handlers.get(commandId)
    if (!handler) throw new Error(`Unknown extension command: ${commandId}`)
    await handler()
  }
}
