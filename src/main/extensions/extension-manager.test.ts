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

  it('reloads three times and keeps one tab and one handler per extension', async () => {
    const root = mkdtempSync(join(tmpdir(), 'cf-ext-'))
    dirs.push(root)
    const pluginsDir = join(root, 'plugins')
    const storageDir = join(root, 'storage')
    mkdirSync(pluginsDir, { recursive: true })
    const messages: string[] = []
    const manager = new ExtensionManager({
      pluginsDir,
      stateFile: join(root, 'extensions.json'),
      storageDir,
      getWorkspacePath: () => '/workspace',
      notify: (message) => messages.push(message)
    })

    for (const id of ['alpha', 'beta']) {
      const folder = join(pluginsDir, id)
      mkdirSync(folder, { recursive: true })
      writeFileSync(join(folder, 'manifest.json'), JSON.stringify({
        id,
        name: id,
        version: '1.0.0',
        description: id,
        main: 'index.js',
        contributes: { commands: [{ id: 'run', title: `Run ${id}` }] }
      }))
      writeFileSync(
        join(folder, 'index.js'),
        `module.exports = { activate: (api) => {
          api.registerSettingsTab({ id: '${id}-settings', title: '${id} settings' })
          api.registerCommand('run', () => { api.showMessage('ran-${id}') })
          return () => { api.showMessage('disposed-${id}') }
        } }`
      )
    }

    await manager.load()
    expect(manager.getSettingsTabs()).toHaveLength(2)
    expect(manager.getHandlerCount()).toBe(2)

    await manager.reload()
    await manager.reload()
    await manager.reload()

    const tabs = manager.getSettingsTabs()
    expect(tabs).toHaveLength(2)
    expect(tabs).toEqual([
      { id: 'alpha-settings', title: 'alpha settings' },
      { id: 'beta-settings', title: 'beta settings' }
    ])
    expect(manager.getHandlerCount()).toBe(2)
    expect(messages.filter((message) => message === 'disposed-alpha')).toHaveLength(3)
    expect(messages.filter((message) => message === 'disposed-beta')).toHaveLength(3)

    await manager.runCommand('ext:alpha:run')
    expect(messages.at(-1)).toBe('ran-alpha')

    await manager.setEnabled('alpha', false)
    expect(manager.getSettingsTabs()).toHaveLength(1)
    expect(manager.getHandlerCount()).toBe(1)

    await manager.setEnabled('alpha', true)
    expect(manager.getSettingsTabs()).toHaveLength(2)
    expect(manager.getHandlerCount()).toBe(2)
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