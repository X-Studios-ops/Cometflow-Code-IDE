import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ExtensionManager } from './extension-manager'

describe('ExtensionManager', () => {
  const dirs: string[] = []
  afterEach(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
    dirs.length = 0
  })

  function makeManager() {
    const root = mkdtempSync(join(tmpdir(), 'cf-ext-'))
    dirs.push(root)
    const pluginsDir = join(root, 'plugins')
    const storageDir = join(root, 'storage')
    mkdirSync(pluginsDir, { recursive: true })
    const manager = new ExtensionManager({
      pluginsDir,
      stateFile: join(root, 'extensions.json'),
      storageDir,
      getWorkspacePath: () => '/workspace',
      notify: () => undefined
    })
    return { root, pluginsDir, manager }
  }

  it('persists enable and disable', async () => {
    const { pluginsDir, manager } = makeManager()
    const folder = join(pluginsDir, 'demo')
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'manifest.json'), JSON.stringify({
      id: 'demo',
      name: 'Demo',
      version: '1.0.0',
      description: 'demo',
      main: 'index.js',
      contributes: { commands: [{ id: 'run', title: 'Run demo' }] }
    }))
    writeFileSync(join(folder, 'index.js'), 'module.exports = { activate: (api) => { api.registerCommand("run", () => {}) } }')

    await manager.load()
    expect(manager.getRecords()[0]!.enabled).toBe(true)

    await manager.setEnabled('demo', false)
    expect(manager.getRecords()[0]!.enabled).toBe(false)
    expect(manager.getCommands()).toHaveLength(0)

    const reloaded = new ExtensionManager({
      pluginsDir: manager.getPluginsDir(),
      stateFile: join(dirs[0]!, 'extensions.json'),
      storageDir: join(dirs[0]!, 'storage'),
      getWorkspacePath: () => '/workspace',
      notify: () => undefined
    })
    await reloaded.load()
    expect(reloaded.getRecords()[0]!.enabled).toBe(false)
  })

  it('isolates a plugin that throws on activation', async () => {
    const { pluginsDir, manager } = makeManager()
    const folder = join(pluginsDir, 'bad')
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'manifest.json'), JSON.stringify({
      id: 'bad',
      name: 'Bad',
      version: '1.0.0',
      description: 'bad',
      main: 'index.js'
    }))
    writeFileSync(join(folder, 'index.js'), 'module.exports = { activate: () => { throw new Error("boom") } }')

    const records = await manager.load()
    expect(records[0]!.error).toContain('boom')
    expect(manager.getRecords()).toHaveLength(1)
  })

  it('runs a contributed command', async () => {
    const { pluginsDir, manager } = makeManager()
    const folder = join(pluginsDir, 'demo')
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'manifest.json'), JSON.stringify({
      id: 'demo',
      name: 'Demo',
      version: '1.0.0',
      description: 'demo',
      main: 'index.js',
      contributes: { commands: [{ id: 'run', title: 'Run demo' }] }
    }))
    writeFileSync(join(folder, 'index.js'), 'module.exports = { activate: (api) => { api.registerCommand("run", () => { api.showMessage("hi") }) } }')

    await manager.load()
    await manager.runCommand('ext:demo:run')
    expect(manager.getCommands()[0]!.title).toBe('Run demo')
  })
})