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
  activationTimeoutMs?: number
}

interface ActiveExtension {
  tabs: unknown[]
  disposers: Array<() => void>
}

export class ExtensionManager {
  private pluginsDir: string
  private stateFile: string
  private storageDir: string
  private getWorkspacePath: () => string | null
  private notify: (message: string) => void
  private activationTimeoutMs: number
  private records: ExtensionRecord[] = []
  private handlers = new Map<string, (args?: unknown) => Promise<void> | void>()
  private active = new Map<string, ActiveExtension>()

  constructor(options: ManagerOptions) {
    this.pluginsDir = options.pluginsDir
    this.stateFile = options.stateFile
    this.storageDir = options.storageDir
    this.getWorkspacePath = options.getWorkspacePath
    this.notify = options.notify
    this.activationTimeoutMs = options.activationTimeoutMs ?? 5_000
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

  /** Removes the handlers, settings tabs, and cleanup listeners of one extension. */
  private disposeExtension(id: string): void {
    const entry = this.active.get(id)
    if (!entry) return
    this.active.delete(id)
    const prefix = `ext:${id}:`
    for (const key of [...this.handlers.keys()]) {
      if (key.startsWith(prefix)) this.handlers.delete(key)
    }
    for (const dispose of entry.disposers.splice(0).reverse()) {
      try {
        dispose()
      } catch {
        // A broken cleanup must not keep the other extensions from disposing.
      }
    }
  }

  /** Disposes every active extension before a reload or a fresh load. */
  private disposeAll(): void {
    for (const id of [...this.active.keys()]) {
      this.disposeExtension(id)
    }
    this.handlers.clear()
  }

  private activate(record: ExtensionRecord): void {
    this.disposeExtension(record.id)
    const entry: ActiveExtension = { tabs: [], disposers: [] }
    this.active.set(record.id, entry)
    const entryPath = join(record.folderPath, record.main)
    const code = readFileSync(entryPath, 'utf8')
    const module = {
      exports: {} as {
        activate?: (api: unknown) => void | Promise<void> | (() => void) | { dispose?: () => void }
      }
    }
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
        entry.tabs.push(tab)
      },
      onDispose: (dispose: () => void) => {
        if (typeof dispose === 'function') entry.disposers.push(dispose)
      },
      notifications: Object.freeze([])
    }

    if (typeof exported.activate === 'function') {
      const result = exported.activate(api)
      if (result && typeof (result as Promise<void>).then === 'function') {
        const activationPromise = Promise.resolve(result as Promise<void>)
        let timer: NodeJS.Timeout | undefined
        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`Extension activation timed out after ${this.activationTimeoutMs} ms.`)), this.activationTimeoutMs)
        })
        void Promise.race([activationPromise, timeoutPromise])
          .then(() => {
            if (timer) clearTimeout(timer)
          })
          .catch((error: unknown) => {
            if (timer) clearTimeout(timer)
            this.disposeExtension(record.id)
            record.error = error instanceof Error ? error.message : String(error)
          })
      } else if (typeof result === 'function') {
        entry.disposers.push(result)
      } else if (result && typeof result.dispose === 'function') {
        entry.disposers.push(() => result.dispose?.())
      }
    }
  }

  async load(): Promise<ExtensionRecord[]> {
    this.disposeAll()
    this.records = this.scan()
    for (const record of this.records) {
      if (!record.enabled || record.error) continue
      try {
        this.activate(record)
      } catch (error) {
        this.disposeExtension(record.id)
        record.error = error instanceof Error ? error.message : String(error)
      }
    }
    return this.records
  }

  async reload(): Promise<ExtensionRecord[]> {
    // load() disposes every old tab, handler, and cleanup listener first.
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
        this.disposeExtension(id)
        record.error = error instanceof Error ? error.message : String(error)
      }
    } else {
      this.disposeExtension(id)
    }
    return record
  }

  getSettingsTabs(): unknown[] {
    const tabs: unknown[] = []
    for (const entry of this.active.values()) tabs.push(...entry.tabs)
    return tabs
  }

  getHandlerCount(): number {
    return this.handlers.size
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
