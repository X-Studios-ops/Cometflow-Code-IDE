import { describe, expect, it, vi } from 'vitest'
import { createCommandRegistry } from './command-registry'

describe('command registry', () => {
  it('registers commands, lists shortcuts, and runs them', async () => {
    const registry = createCommandRegistry()
    const run = vi.fn()
    const off = registry.register({ id: 'save-all', label: 'Save All Files', shortcut: 'Ctrl+Shift+S', run })
    expect(registry.list().map((command) => command.id)).toContain('save-all')
    expect(registry.list().find((command) => command.id === 'save-all')?.shortcut).toBe('Ctrl+Shift+S')
    const ok = await registry.run('save-all')
    expect(ok).toBe(true)
    expect(run).toHaveBeenCalledTimes(1)
    off()
    expect(registry.list().map((command) => command.id)).not.toContain('save-all')
  })

  it('returns false for unknown commands', async () => {
    const registry = createCommandRegistry()
    expect(await registry.run('nope')).toBe(false)
  })
})
