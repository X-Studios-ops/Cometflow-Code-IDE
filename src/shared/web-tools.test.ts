import { describe, expect, it } from 'vitest'
import { classifySql, detectDevServerCommand, detectPreviewUrl, serializeRequestHistory, parseRequestHistory, substituteVariables, validateJson, validateYaml } from './web-tools'

describe('web tools', () => {
  it('validates json', () => {
    expect(validateJson('{ bad }').ok).toBe(false)
    expect(validateJson('{"ok":true}').ok).toBe(true)
  })
  it('validates yaml', () => {
    expect(validateYaml('a: 1').ok).toBe(true)
    expect(validateYaml('a: [').ok).toBe(false)
  })
  it('substitutes variables', () => {
    expect(substituteVariables('{{baseUrl}}/x', { baseUrl: 'http://localhost' })).toBe('http://localhost/x')
  })
  it('detects dev command and url', () => {
    expect(detectDevServerCommand('{"scripts":{"dev":"vite"}}')?.command).toBe('vite')
    expect(detectPreviewUrl('Local: http://localhost:5173/')).toBe('http://localhost:5173/')
  })
  it('classifies sql', () => {
    expect(classifySql('SELECT * FROM t')).toBe('read')
    expect(classifySql('DELETE FROM t')).toBe('write')
  })
  it('serializes request history', () => {
    const history = [{ id: '1', method: 'GET', url: '/x', headers: {}, body: '' }]
    const parsed = parseRequestHistory(serializeRequestHistory(history))
    expect(parsed).toHaveLength(1)
  })
})