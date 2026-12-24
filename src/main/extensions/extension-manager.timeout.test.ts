import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ExtensionManager } from './extension-manager'

describe('ExtensionManager activation timeout', () => {
  const dirs: string[] = []
  afterEach(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); dirs.length = 0 })

  it('marks an extension as errored when activation hangs', async () => {
    const root = mkdtempSync(join(tmpdir(), 'cf-ext-timeout-'))
    dirs.push(root)
    const pluginsDir = join(root, 'plugins')
    const storageDir = join(root, 'storage')
    mkdirSync(pluginsDir, { recursive: true })
    const folder = join(pluginsDir, 'hang')
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'manifest.json'), JSON.stringify({ id: 'hang', name: 'Hang', version: '1.0.0', description: 'hang', main: 'index.js' }))
    writeFileSync(join(folder, 'index.js'), 'module.exports = { activate: () => new Promise(() => {}) }')

    const manager = new ExtensionManager({ pluginsDir, stateFile: join(root, 'extensions.json'), storageDir, getWorkspacePath: () => '/workspace', notify: () => undefined, activationTimeoutMs: 50 })
    const records = await manager.load()
    // allow microtask/macrotask for timeout
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(records[0]!.error).toMatch(/timed out/i)
  })
})
