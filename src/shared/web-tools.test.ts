import { describe, expect, it, vi } from 'vitest'
import { capHistory, classifySql, createReloadScheduler, detectDevServerCommand, detectPreviewUrl, formatWebSocketFrame, maskSecret, parseApiCollections, parseRequestHistory, serializeApiCollections, serializeRequestHistory, substituteVariables, validateJson, validateYaml } from './web-tools'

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
  it('caps history', () => {
    expect(capHistory([1, 2, 3], 2)).toEqual([2, 3])
  })
  it('formats websocket frame', () => {
    expect(formatWebSocketFrame('sent', 'hi', 0)).toContain('-> hi')
  })
  it('masks secrets', () => {
    expect(maskSecret('secretvalue')).not.toBe('secretvalue')
  })
  it('serializes collections', () => {
    const history = [{ id: '1', method: 'GET', url: '/x', headers: {}, body: '' }]
    const collections = [{ name: 'c', folders: [{ name: 'f', requests: history }] }]
    const parsedCollections = parseApiCollections(serializeApiCollections(collections))
    expect(parsedCollections).toHaveLength(1)
  })
  it('debounces reloads', () => {
    vi.useFakeTimers()
    const reload = vi.fn()
    const scheduler = createReloadScheduler(reload, 50)
    scheduler.schedule()
    scheduler.schedule()
    expect(reload).not.toHaveBeenCalled()
    vi.advanceTimersByTime(50)
    expect(reload).toHaveBeenCalledOnce()
    scheduler.cancel()
    vi.useRealTimers()
  })
})
