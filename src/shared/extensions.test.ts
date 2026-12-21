import { describe, expect, it } from 'vitest'
import { mergeExtensionCommands, validateExtensionManifest } from './extensions'

describe('extension manifests', () => {
  it('accepts a valid manifest', () => {
    const result = validateExtensionManifest({
      id: 'hello-plugin',
      name: 'Hello',
      version: '1.0.0',
      description: 'desc',
      main: 'index.js',
      contributes: { commands: [{ id: 'hello', title: 'Hello' }] }
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.manifest.id).toBe('hello-plugin')
      expect(result.manifest.contributes?.commands?.[0]?.title).toBe('Hello')
    }
  })

  it('rejects a manifest without required fields', () => {
    const result = validateExtensionManifest({ id: 'x' })
    expect(result.ok).toBe(false)
  })

  it('rejects malformed contributed commands', () => {
    const result = validateExtensionManifest({
      id: 'x',
      name: 'X',
      version: '1.0.0',
      description: '',
      main: 'index.js',
      contributes: { commands: [{ id: 'a' }] }
    })
    expect(result.ok).toBe(false)
  })
})

describe('extension command merging', () => {
  it('adds contributed commands to the palette list', () => {
    const merged = mergeExtensionCommands([{ id: 'save', label: 'Save File' }], [
      { extensionId: 'hello', id: 'hello', title: 'Say hello' }
    ])
    expect(merged).toHaveLength(2)
    expect(merged[1]!.label).toBe('Say hello')
    expect(merged[1]!.group).toBe('Extension')
  })
})