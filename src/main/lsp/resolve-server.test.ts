import { describe, expect, it } from 'vitest'
import { resolveLanguageServerCommand } from './resolve-server'

describe('resolveLanguageServerCommand', () => {
  it('returns a command for TypeScript', () => {
    const command = resolveLanguageServerCommand('typescript')
    expect(typeof command).toBe('string')
    expect(command.length).toBeGreaterThan(0)
  })

  it('returns a command for Python', () => {
    const command = resolveLanguageServerCommand('python')
    expect(typeof command).toBe('string')
    expect(command.length).toBeGreaterThan(0)
  })
})
